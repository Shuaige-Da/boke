"""本机文件传输验收。仅在临时服务器中模拟保存对话框，用浏览器私有文件系统实际读写。"""

import asyncio
import hashlib
import os
import secrets
import tempfile
import threading
import time
import zipfile
from pathlib import Path

from review import ROOT, create_app, sync_playwright, uvicorn

OUT = ROOT / "frontend/tests/output"
URL = "http://127.0.0.1:18735"
MB = 1024 * 1024


def audit(pw, folder):
    browser = pw.chromium.launch(
        args=["--enable-unsafe-swiftshader", "--no-proxy-server"]
    )
    page = browser.new_page(
        viewport={"width": 1366, "height": 768}, reduced_motion="reduce"
    )
    page.set_default_timeout(20000)
    errors = []
    page.on("pageerror", lambda e: (errors.append(str(e)), print(e, flush=True)))
    page.on(
        "console",
        lambda m: print(m.text[:200], flush=True) if m.type == "error" else None,
    )
    page.add_init_script("""window.showSaveFilePicker=async ({suggestedName})=>{
        const dir=await navigator.storage.getDirectory();
        return window.savedFile=await dir.getFileHandle(suggestedName,{create:true})
    }""")
    key = secrets.token_urlsafe(20)
    page.goto(URL + "/#admin")
    page.get_by_label("书房密码").fill(key)
    page.get_by_label("确认密码").fill(key)
    page.locator(".desk .write").click()

    def wait(expr, timeout=20000):
        try:
            page.wait_for_function(expr, timeout=timeout)
        except Exception:
            print(page.locator("#admin").inner_text(), flush=True)
            raise

    def click(label):
        page.get_by_role("button", name=label, exact=True).first.click()

    def open_files():
        wait("blog?.signed && blog.prefs && !blog.busy")
        click("文件管理")
        page.mouse.move(720, 450)
        wait("blog.storageInfo && !blog.busy")

    def upload(path, label="选择文件"):
        with page.expect_file_chooser() as chooser:
            click(label)
        chooser.value.set_files(path)

    def shot(name, w=1366, h=768):
        page.set_viewport_size(dict(width=w, height=h))
        page.wait_for_timeout(440)
        page.screenshot(path=OUT / (name + ".jpg"), quality=90)
        assert page.eval_on_selector(".ownerBody", "x=>x.scrollWidth<=x.clientWidth+1")
        assert page.eval_on_selector(
            ".ownerMenu", "x=>x.getBoundingClientRect().left>=0"
        )

    open_files()
    assert page.evaluate("blog.storageInfo.limit") == 500
    # 直接写服务器目录，等待页面自动同步，不触发手动刷新。
    subfolder = folder / "files" / "归档"
    subfolder.mkdir()
    external = subfolder / "直接放入.bin"
    raw = os.urandom(2 * MB + 33)
    external.write_bytes(raw)
    page.get_by_text("归档/直接放入.bin", exact=True).wait_for(timeout=12000)
    with page.expect_download() as download:
        page.get_by_text("普通下载", exact=True).click()
    assert download.value.suggested_filename == external.name
    assert download.value.path().read_bytes() == raw
    click("并行下载")
    wait("!blog.fileJob && blog.studyAlert.includes('下载完成')")
    received = page.evaluate("""async () => {
        const bytes=await (await savedFile.getFile()).arrayBuffer();
        return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('')
    }""")
    assert received == hashlib.sha256(raw).hexdigest()
    shot("server-scan")
    external.unlink()
    wait("blog.storageInfo.files.length===0", 12000)
    print(
        "External file auto-scan, normal/parallel download and removal passed",
        flush=True,
    )
    assert "本地预览" in page.locator(".fileServer").inner_text()
    assert Path(page.locator(".fileServer code").inner_text()) == folder / "files"
    page.context.grant_permissions(["clipboard-read", "clipboard-write"])
    click("复制目录")
    wait("blog.studyAlert.includes('已复制服务器路径')")
    assert Path(page.evaluate("navigator.clipboard.readText()")) == folder / "files"
    page.get_by_text("调整上限", exact=True).click()
    page.get_by_label("单个文件上限").fill("600")
    (subfolder / "手动放入.txt").write_text("test", encoding="utf-8")
    wait("blog.storageInfo.files.length===1", 12000)
    assert page.get_by_label("单个文件上限").input_value() == "600"
    page.once("dialog", lambda dialog: dialog.accept())
    click("删除")
    wait("!blog.busy && !blog.storageInfo.files.length")
    assert not (subfolder / "手动放入.txt").exists()
    click("保存上限")
    wait("blog.storageInfo.limit===600 && !blog.busy")
    page.get_by_text("调整上限", exact=True).click()
    path = folder / "项目归档 01.zip"
    with zipfile.ZipFile(path, "w") as archive:
        archive.writestr("随机样本.bin", os.urandom(19 * MB + 213))
    data = path.read_bytes()
    upload(path)
    wait("blog.fileJob?.phase==='上传中' && blog.fileJob.done>=1")
    click("暂停")
    wait("blog.fileJob?.phase==='已暂停' && !blog.fileJob.running")
    page.wait_for_timeout(350)
    page.reload()
    open_files()
    item = page.evaluate("blog.storageInfo.files[0]")
    assert 0 < item["received"] < 20, item
    assert page.evaluate("blog.storageInfo.limit") == 600
    requests.clear()
    upload(path, "选择原文件续传")
    wait("!blog.fileJob && blog.storageInfo.files[0].received===20")
    assert len(requests) == 20 - item["received"], requests
    print("Resumed upload from", item["received"], "chunks", flush=True)
    click("并行下载")
    wait("blog.fileJob?.phase==='下载中' && blog.fileJob.done>=1")
    click("暂停")
    wait("blog.fileJob?.phase==='已暂停' && !blog.fileJob.running")
    page.wait_for_timeout(300)
    page.reload()
    open_files()
    requests.clear()
    click("并行下载")
    wait("!blog.fileJob && blog.studyAlert.includes('下载完成')")
    assert 0 < len(requests) < 20, requests
    sha = page.evaluate("""async () => {
        const bytes=await (await savedFile.getFile()).arrayBuffer();
        return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('')
    }""")
    assert sha == hashlib.sha256(data).hexdigest()
    print("Resumed download fetched", len(requests), "chunks. SHA-256 OK.", flush=True)
    with page.expect_download() as result:
        page.get_by_text("普通下载", exact=True).first.click()
    assert result.value.suggested_filename == path.name
    assert result.value.path().read_bytes() == data
    page.get_by_text("查看服务器完整路径", exact=True).click()
    assert Path(page.locator(".fileName code").inner_text()).read_bytes() == data
    click("复制路径")
    wait("blog.studyAlert.includes('已复制服务器路径')")
    assert (
        Path(page.evaluate("navigator.clipboard.readText()"))
        == folder / "files" / item["id"]
    )
    shot("files-server-path")
    page.get_by_text("查看服务器完整路径", exact=True).click()
    requests.clear()
    upload(path)
    wait("!blog.fileJob && blog.studyAlert.includes('已跳过重复上传')")
    assert not requests
    files = [folder / name for name in ("课程报告.docx", "实验数据.xlsx", "笔记.pdf")]
    for file in files:
        file.write_bytes(os.urandom(13121))
    upload(files)
    wait("!blog.fileJob && blog.storageInfo.files.length===4")
    shot("files")
    shot("files-mobile", 390, 844)
    shot("files-small", 320, 640)
    page.get_by_label("搜索文件名").fill("项目归档")
    assert page.locator(".fileEntry").count() == 1
    page.once("dialog", lambda dialog: dialog.accept())
    click("删除")
    wait("blog.storageInfo.files.length===3 && !blog.busy")
    assert peak["upload"] >= 2 and peak["download"] >= 2, peak
    print("Peak requests", peak, flush=True)
    if os.getenv("CHECK_LARGE"):
        page.set_viewport_size({"width": 1366, "height": 768})
        page.get_by_text("调整上限", exact=True).click()
        page.get_by_label("单个文件上限").fill("500")
        click("保存上限")
        wait("blog.storageInfo.limit===500 && !blog.busy")
        large = folder / "500MB.7z"
        with large.open("wb") as f:
            for i in range(500):
                f.write(i.to_bytes(4, "little") * (MB // 4))
        upload(large)
        wait("!blog.fileJob && blog.storageInfo.files[0].received===500", 180000)
        with page.expect_download() as result:
            page.get_by_text("普通下载", exact=True).first.click()
        with large.open("rb") as src, result.value.path().open("rb") as dst:
            assert (
                hashlib.file_digest(src, "sha256").digest()
                == hashlib.file_digest(dst, "sha256").digest()
            )
        print("500 MB round trip verified", flush=True)
    assert not errors, errors
    browser.close()


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True)
    requests = []
    active = {"upload": 0, "download": 0}
    peak = active.copy()
    with tempfile.TemporaryDirectory() as d:
        folder = Path(d)
        app = create_app(folder / "isolated.sqlite3")

        @app.middleware("http")
        async def throttle(request, call_next):
            path = request.url.path
            if "/files/parts/" not in path and not path.endswith("/download"):
                return await call_next(request)
            op = "upload" if "/parts/" in path else "download"
            requests.append(request.headers.get("range", path))
            active[op] += 1
            peak[op] = max(peak[op], active[op])
            try:
                await asyncio.sleep(0.12 if len(requests) < 40 else 0)
                return await call_next(request)
            finally:
                active[op] -= 1

        srv = uvicorn.Server(
            uvicorn.Config(app, host="127.0.0.1", port=18735, log_level="error")
        )
        thread = threading.Thread(target=srv.run, daemon=True)
        thread.start()
        try:
            for _ in range(100):
                if srv.started:
                    break
                time.sleep(0.05)
            assert srv.started
            with sync_playwright() as pw:
                audit(pw, folder)
        finally:
            srv.should_exit = True
            thread.join(5)
