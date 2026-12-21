"""本地端到端验收。服务只连接临时数据库，不修改本人的书房。"""

import os
import secrets
import sys
import threading
import time
import tempfile
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))
# 仅在本机选择外层 Python 里已安装的浏览器驱动时使用。
if sys.prefix == sys.base_prefix:
    sys.path.insert(0, str(ROOT / "backend/.venv/Lib/site-packages"))
import uvicorn
from app.main import create_app


def audit(pw):
    exe = list(
        Path(os.getenv("LOCALAPPDATA", ".")).glob(
            "ms-playwright/chromium_headless_shell-*/*/chrome-headless-shell.exe"
        )
    )
    browser = pw.chromium.launch(
        executable_path=str(exe[0]) if exe else None,
        args=["--enable-unsafe-swiftshader", "--no-proxy-server"],
    )
    failures = []
    key = secrets.token_urlsafe(20)

    def visit(mobile=False):
        page = browser.new_page(
            viewport=(
                {"width": 390, "height": 844} if mobile else {"width": 1366, "height": 768}
            ),
            has_touch=mobile,
            is_mobile=mobile,
            reduced_motion="reduce",
        )
        page.on(
            "response",
            lambda r: print(r.status, r.url, flush=True) if r.status >= 400 else None,
        )
        page.on("pageerror", lambda e: (print(e, flush=True), failures.append(str(e))))
        page.on(
            "console", lambda m: failures.append(m.text[:160]) if m.type == "error" else None
        )
        page.set_default_timeout(9500)
        page.goto("http://127.0.0.1:18731")
        page.wait_for_function("world.ready && !!blog")
        return page

    t = visit()

    def click(s):
        t.locator(s).first.click()

    def fill(s, x):
        t.locator(s).first.fill(x)

    def button(label):
        t.get_by_role("button", name=label, exact=True).first.click()

    def choose(control, value):
        control.click()
        options = t.locator(".permissionMenu [role=menuitemradio]")
        assert options.count() == 2
        assert not t.locator(".permissionMenu [data-value=inherit]").count()
        t.locator(f".permissionMenu [data-value={value}]").click()
        assert not t.locator(".permissionMenu").count()

    def check_actions(selector):
        actions = t.locator(selector).first.locator(".accessButton, .rowAction")
        assert actions.count() == 3
        assert actions.evaluate_all("""buttons => buttons.every(btn => {
            return btn.offsetHeight === 34 && parseFloat(getComputedStyle(btn).borderRadius) >= 17
                && btn.offsetTop === buttons[0].offsetTop;
        })""")

    def wait(expr):
        t.wait_for_function(expr)

    def photo(n):
        t.wait_for_timeout(350)
        t.screenshot(path=str(ROOT / ("docs/review/" + n + ".jpg")), quality=91)

    assert t.evaluate("Array.from({length:12},(_,i)=>calendarSeason(new Date(2026,i,1)))") == [
        3,
        3,
        0,
        0,
        0,
        1,
        1,
        1,
        2,
        2,
        2,
        3,
    ]
    t.evaluate("blog.setHour(805)")
    for season in range(4):
        click(f".introSeasons button:nth-child({season+2})")
        wait(f"world.season==={season} && blog.season==={season} && !blog.swapping")
        t.evaluate("world.visit(true)")
        for pose in ["wave", "point", "stretch", "fish", "sit", "pet"]:
            t.evaluate(
                """id=>{
                world.auto=false;
                world.doMove("boy",id);
                world.step(id==="fish"?3:id==="sit"?4:1.6)
            }""",
                pose,
            )
            assert t.evaluate("world.boyPose") == pose
            t.evaluate("world.step(14)")
        t.evaluate("world.visit(false)")
    click(".introSeasons button:first-child")
    wait("!blog.swapping")
    click("#hit-hut")
    photo("setup")
    fill('[aria-label="书房密码"]', key)
    fill('[aria-label="确认密码"]', key)
    click(".desk .write")
    wait("blog.signed && !!blog.prefs && !blog.busy")
    count = t.evaluate("blog.items.length")
    assert count < 10
    wait("!!blog.wireDesk.path")
    t.locator(".ownerMenu").hover()
    t.wait_for_timeout(350)
    assert t.evaluate(
        "Math.abs(blog.wireDesk.dots[0][0]-document.querySelector('.ownerMenu').getBoundingClientRect().right)<3"
    )
    t.mouse.move(680, 420)
    t.wait_for_timeout(350)
    photo("owner")
    button("写文章")
    fill('[aria-label="文章标题"]', "写给山谷的信")
    fill(".manuscript .groupField input", "山谷手记")
    fill(
        '[aria-label="文章正文"]',
        "山谷沉入黄昏。\n\n## 风从窗台经过\n\n我们在这里听了一会儿风。",
    )
    wait("document.querySelector('.readingPane h2')?.textContent==='风从窗台经过'")
    click(".writingPane .paneZoom")
    assert not t.locator(".readingPane").is_visible()
    assert (
        t.locator(".splitWriting").bounding_box()["height"]
        >= t.locator(".ownerMain").bounding_box()["height"] - 2
    )
    click(".writingPane .paneZoom")
    click(".readingPane .paneZoom")
    assert not t.locator(".writingPane textarea").is_visible()
    assert (
        t.locator(".readingPane").bounding_box()["height"]
        >= t.locator(".ownerMain").bounding_box()["height"] - 2
    )
    photo("previewFull")
    click(".readingPane .paneZoom")
    d = t.locator(".paneDivider").bounding_box()
    t.mouse.move(d["x"] + 8, d["y"] + 40)
    t.mouse.down()
    t.mouse.move(d["x"] + 110, d["y"] + 40, steps=5)
    t.mouse.up()
    assert t.evaluate("blog.splitRatio>55")
    t.locator(".paneDivider").dblclick()
    wait("blog.splitRatio===50")
    with t.expect_popup() as tab:
        click(".ownerTools a")
    preview = tab.value
    preview.wait_for_function("world.ready && !!blog")
    toggle = preview.locator(".previewToggle").bounding_box()
    original = t.locator(".ownerTools a").bounding_box()
    assert abs(toggle["y"] - original["y"]) < 2 and abs(toggle["x"] - original["x"]) < 2
    with preview.expect_event("close", timeout=5000):
        preview.locator(".previewToggle").click()
    assert t.locator("textarea[aria-label=文章正文]").input_value().startswith("山谷")
    assert t.evaluate("blog.desk==='draft' && blog.dirty")
    wait("blog.drift==='已自动保存'")
    button("保存草稿")
    wait("!!blog.edit.id && !blog.busy")
    assert t.evaluate("blog.items.length") == count
    photo("draft")
    button("发布文章")
    wait(f"blog.items.length==={count+1} && !blog.busy")
    click(".return")
    click("#enter")
    click("#nav button:nth-child(2)")
    click(".row")
    wait('blog.story && blog.story[0]==="写给山谷的信" && !blog.phase')
    t.evaluate("blog.pane='评论'")
    fill('textarea[aria-label="评论内容"]', "等过几天再看雪。")
    button("发表评论")
    wait("!blog.commentBusy && !blog.ink && !blog.notes.length")
    click(".readTop button")
    wait("blog.rid<0")
    click("#nav button:nth-child(5)")
    click(".mailCTA")
    fill("#messageText", "我来湖边走一走。")
    click(".chooseArt button:nth-child(4)")
    click(".mailCTA")
    wait("!blog.letters.length && !blog.writing")
    t.keyboard.press("Escape")
    click('.brand[aria-label="回到欢迎画面"]')
    click("#hit-hut")
    wait("blog.reviewNotes.length===1")
    click(".ownerMenu button[aria-label=审核]")
    wait("blog.inbox.length===2&&!blog.busy")
    photo("reviewDesk")
    assert t.evaluate("""Array.from(document.querySelectorAll('.messageItem')).every(row =>
        row.querySelector('.reviewLine').getBoundingClientRect().bottom <=
        row.querySelector('p').getBoundingClientRect().top + 1)""")
    click(".reviewTabs button:nth-child(2)")
    fill(".messageItem textarea", "冬天的湖边很安静。")
    button("保存回信")
    wait("!blog.busy && blog.studyAlert==='回信已保存'")
    assert not t.evaluate("blog.ownerMail[0].approved")
    assert not t.evaluate("api('/mail').then(rows=>rows.length)")
    choose(t.locator(".messageItem .accessButton"), "show")
    wait("blog.ownerMail[0].approved && !blog.busy")
    assert t.evaluate("api('/mail').then(rows=>rows[0].reply)") == "冬天的湖边很安静。"
    click(".reviewTabs button:nth-child(3)")
    choose(t.locator(".messageItem .accessButton"), "show")
    wait("blog.reviewNotes[0].approved && !blog.busy")
    choose(t.locator(".messageItem .accessButton"), "hide")
    wait("blog.reviewNotes[0].hidden && !blog.busy")
    choose(t.locator(".messageItem .accessButton"), "show")
    wait("!blog.reviewNotes[0].hidden && !blog.busy")
    click(".ownerMenu button[aria-label=文章]")
    wait("!blog.busy && blog.locker==='posts'")
    photo("permissions")
    trigger = t.locator(".sectionRules .accessButton[aria-label=技术分享]")
    t.emulate_media(reduced_motion="no-preference")
    check_actions(".ownerRow[data-post]")
    field = t.locator(".fieldButton[aria-label=筛选分组]")
    field.click()
    popup = t.locator(".fieldMenu")
    # 验证原框先微弹，再向下展开。只检查动画名无法发现菜单直接跳到全高。
    frames = popup.evaluate("""e => {
        const animation = e.getAnimations().find(a => a.animationName === "permissionOpen");
        animation.pause();
        const duration = animation.effect.getTiming().duration;
        return [0, 0.14, 0.32, 1].map(t => {
            animation.currentTime = t * duration;
            const {width, height, y} = e.getBoundingClientRect();
            return {width, height, y};
        });
    }""")
    start, bounce, middle, end = frames
    button_box = field.bounding_box()
    assert field.evaluate("e=>getComputedStyle(e).opacity") == "0"
    assert abs(start["height"] - button_box["height"]) < 1
    assert abs(start["width"] - button_box["width"]) < 1
    assert start["width"] < bounce["width"] < start["width"] * 1.05
    assert bounce["height"] < middle["height"] < end["height"]
    assert all(abs(frame["y"] - start["y"]) < 1 for frame in frames)
    assert popup.evaluate("e=>getComputedStyle(e).borderRadius") == field.evaluate(
        "e=>getComputedStyle(e).borderRadius"
    )
    t.keyboard.press("Escape")
    assert field.evaluate("e=>document.activeElement===e")
    trigger.click()
    menu = t.locator(".permissionMenu")
    assert menu.evaluate("e=>getComputedStyle(e).animationName") == "permissionOpen"
    photo("openAccess")
    t.keyboard.press("ArrowDown")
    assert t.evaluate("document.activeElement.dataset.value") == "owner"
    t.keyboard.press("Escape")
    t.emulate_media(reduced_motion="reduce")
    assert not t.locator(".permissionMenu").count() and t.locator(".ownerMain").is_visible()
    assert not t.locator(
        '.ownerMenu [aria-label="视频"],.ownerMenu [aria-label="背景"],.ownerMenu [aria-label="开放权限"]'
    ).count()
    assert t.locator(".sectionRules .accessButton[aria-label=技术分享]").count() == 1
    assert not t.locator(".sectionRules .accessButton[aria-label=摄影相册]").count()
    choose(t.locator(".ownerRow .accessButton").first, "owner")
    wait("!blog.busy && blog.deskPosts[0].access==='owner'")
    assert not t.evaluate("blog.items.some(i=>i[4]===blog.deskPosts[0].id)")
    choose(t.locator(".ownerRow .accessButton").first, "public")
    wait("!blog.busy&&blog.deskPosts[0].access==='public'")
    assert t.evaluate("blog.items.some(i=>i[4]===blog.deskPosts[0].id)")
    button("学习资料")
    button("写学习笔记")
    fill('[aria-label="文章标题"]', "课程第一章")
    fill(".manuscript .groupField input", "课程")
    fill('[aria-label="文章正文"]', "private note")
    button("保存笔记")
    wait("blog.edit.id && !blog.busy")
    import io, wave

    sound = io.BytesIO()
    with wave.open(sound, "wb") as audio:
        audio.setparams((1, 2, 8000, 0, "NONE", "not compressed"))
        audio.writeframes(bytes(32000))
    for kind, label, upload in [
        ("album", "摄影相册", str(ROOT / "frontend/public/assets/seasons/land.webp")),
        (
            "music",
            "背景音乐",
            {"name": "湖畔.wav", "mimeType": "audio/wav", "buffer": sound.getvalue()},
        ),
        (
            "study",
            "学习资料",
            {"name": "lesson.md", "mimeType": "text/markdown", "buffer": "## 入门".encode()},
        ),
    ]:
        click(f'.ownerMenu button[aria-label="{label}"]')
        wait(f"blog.locker==='{kind}' && !blog.busy")
        if kind == "album":
            assert t.locator(".sectionRules .accessButton[aria-label=摄影相册]").count() == 1
            fill(".uploadBar input:not([type=file])", "旅行")
        if kind == "study":
            click(".uploadBar .groupPicker .fieldButton")
            click(".fieldMenu [data-value]:has-text('课程')")
            assert t.locator(".uploadBar .groupField input").input_value() == "课程"
        t.locator(".uploadBar input[type=file]").set_input_files(upload)
        wait(f"blog.assetList.length===1 && !blog.busy")
        if kind == "study":
            assert t.locator(".ownerRow .accessButton:enabled").count() == 0
            assert t.evaluate("blog.assetList[0].folder") == "课程"
        else:
            access = t.locator("[data-resource] .accessButton")
            choose(access, "public")
            wait("blog.assetList[0].access==='public' && !blog.busy")
            if kind == "music":
                assert not t.evaluate("blog.resources('music').length")
                assert "未入歌单" in t.locator("[data-resource]").inner_text()
            else:
                assert t.evaluate("blog.resources('album').length") == 1
                photo("albumAccess")
            choose(access, "owner")
            wait("blog.assetList[0].access==='owner' && !blog.busy")
        check_actions("[data-resource]")
        click("[data-resource] .rowAction")
        if kind == "study":
            wait("blog.previewHTML.includes('入门')")
            assert t.locator(".editor .groupField input").input_value() == "课程"
            photo("privateStudy")
            continue
        if kind == "album":
            fill(".editor .groupField input", "临时名称")
            click(".editor .groupPicker .fieldButton")
            click(".fieldMenu [data-value]:has-text('旅行')")
            assert t.locator(".editor .groupField input").input_value() == "旅行"
        choose(t.locator(".accessButton[aria-label=资源权限]"), "public")
        if kind == "music":
            t.locator(".fieldButton[aria-label=播放时段]").press("Enter")
            t.keyboard.press("ArrowDown")
            t.keyboard.press("Enter")
            wait("blog.asset.period==='日间'")
            click(".fieldButton[aria-label=播放时段]")
            click(".fieldMenu [data-value='']")
            wait("!blog.asset.period")
            click(".editor input[type=checkbox]")
        button("保存资源")
        wait(f"blog.resources('{kind}').length===1 && !blog.busy")
    click(".ownerMenu button[aria-label=摄影相册]")
    wait("blog.locker==='album'&&!blog.busy")
    click(".ruleHeading button")
    choose(t.locator(".groupRules .accessButton"), "owner")
    wait("!blog.resources('album').length&&!blog.busy")
    locked = t.locator("[data-resource] .accessButton")
    assert locked.is_disabled() and locked.inner_text().strip() == "仅房主"
    assert not locked.locator(".accessChevron").count()
    choose(t.locator(".groupRules .accessButton"), "public")
    wait("blog.resources('album').length&&!blog.busy")
    click(".ownerMenu button[aria-label=网站分享]")
    button("新增网站分享")
    fill("[aria-label=资源标题]", "FastAPI")
    fill(".editor input[type=url]", "https://fastapi.tiangolo.com/")
    choose(t.locator(".accessButton[aria-label=资源权限]"), "public")
    button("保存资源")
    wait("blog.resources('links').length===1 && !blog.busy")
    for kind, label in [("links", "网站分享"), ("work", "项目")]:
        if kind == "work":
            click(".ownerMenu button[aria-label=项目]")
            button("新增项目")
            fill("[aria-label=资源标题]", "RainWave")
            fill(".editor input[type=url]", "https://github.com/Shuaige-Da/boke")
            button("保存资源")
            wait("blog.assetList.length===1 && !blog.busy")
        access = t.locator("[data-resource] .accessButton").first
        if kind == "work":
            choose(access, "public")
            wait("blog.assetList[0].access==='public' && !blog.busy")
        choose(access, "owner")
        wait(f"blog.assetList[0].access==='owner' && !blog.resources('{kind}').length && !blog.busy")
        choose(access, "public")
        wait(f"blog.assetList[0].access==='public' && blog.resources('{kind}').length===1 && !blog.busy")
    click(".ownerMenu button[aria-label=文章]")
    wait("!blog.busy && blog.locker==='posts'")
    choose(t.locator(".accessButton[aria-label=技术分享]"), "owner")
    wait("!blog.flags.tech && !blog.busy")
    row = t.locator(".ownerRow .accessButton").first
    assert row.is_disabled() and row.inner_text().strip() == "仅房主"
    assert t.evaluate("blog.deskPosts[0].access==='public'")
    photo("lockedAccess")
    click(".ownerRow[data-post] .entryName")
    wait("blog.desk==='draft' && !blog.busy")
    assert t.locator(".accessButton[aria-label=访问权限]").is_disabled()
    click(".ownerHead button")
    wait("!blog.desk && !blog.busy")
    with t.expect_popup() as tab:
        click(".ownerTools a")
    guest = tab.value
    guest.wait_for_function("world.ready && !!blog")
    assert not guest.locator(".cat[aria-label=技术分享]").is_visible()
    assert not guest.locator("#nav button:nth-child(7)").is_visible()
    assert not guest.evaluate("blog.items.some(p=>[1,2,4,8].includes(p[1]))")
    with guest.expect_event("close", timeout=4000):
        guest.locator(".guestReturn").click()
    assert t.evaluate("blog.stage==='admin' && blog.locker==='posts'")
    choose(t.locator(".accessButton[aria-label=技术分享]"), "public")
    wait("blog.flags.tech && !blog.busy")
    assert row.is_enabled() and row.inner_text().strip() == "公开"
    all_posts = t.locator(".accessButton[aria-label=全部文章]")
    choose(all_posts, "owner")
    wait("!blog.busy && !blog.flags.articles")
    assert trigger.is_disabled() and row.is_disabled()
    assert not t.locator(".ownerRow .accessButton:enabled").count()
    choose(all_posts, "public")
    wait("!blog.busy && blog.flags.articles")
    assert row.is_enabled() and row.inner_text().strip() == "公开"
    click(".ownerTools [aria-label='AI 助手']")
    wait("blog.locker==='ai' && !blog.busy")
    if t.evaluate("blog.bot.provider==='local'"):
        fill(".ownerTalk textarea", "请用一句话解释什么是个人博客。")
        t.locator(".ownerTalk textarea").press("Enter")
        t.wait_for_function("blog.currentTalk.length===2 && !blog.busy", timeout=35000)
        photo("ownerAI")
    click(".ownerTools [aria-label=站点设置]")
    wait("blog.locker==='site'&&!blog.busy")
    assert t.locator(".sectionRules .accessButton[aria-label=阁楼]").count() == 1
    assert not t.locator(".sectionRules .accessButton[aria-label=技术分享]").count()
    click(".ownerTools [aria-label=备份恢复]")
    button("创建备份")
    wait("blog.snapshots.length && !blog.busy")
    button("退出登录")
    wait("!blog.signed")
    assert not t.evaluate("fetch('/api/auth/me').then(r=>r.json()).then(x=>x.authenticated)")
    fill('[aria-label="书房密码"]', key)
    click(".write")
    wait("blog.signed && !!blog.prefs")
    click(".return")
    click("#enter")
    photo("homeNew")
    click(".cat[aria-label=润万物小助手]")
    wait("!!document.querySelector('.lakeChat')")
    fill(".lakeChat textarea", "怎么给房主留言？")
    t.locator(".lakeChat textarea").press("Enter")
    wait("blog.lakeChat.length===2 && !blog.lakeBusy")
    assert "审核" in t.locator(".lakeChat .bubble").last.inner_text()
    fill(".lakeChat textarea", "推荐一篇技术文章")
    t.locator(".lakeChat textarea").press("Enter")
    t.wait_for_function("blog.lakeChat.length===4 && !blog.lakeBusy", timeout=40000)
    assert t.locator(".lakeChat .references button").count() > 0
    photo("assistant")
    click(".references button")
    wait("blog.rid>=0&&!blog.phase")
    click(".readTop button")
    wait("blog.rid<0")
    click(".talkFoot button")
    assert not t.locator(".lakeChat .bubble").count()
    click(".cat[aria-label=阁楼]")
    assert t.locator("#spot-shelf,#spot-life").count() == 0
    click("#loftBack")
    wait("!blog.loft")
    click("#nav button:nth-child(3)")
    wait("blog.panel==='网站分享'")
    click(".filters .fieldButton")
    assert t.locator(".fieldMenu.visitorMenu").is_visible()
    t.keyboard.press("Escape")
    assert t.locator(".filters .fieldButton").is_visible()
    click("#nav button:nth-child(4)")
    wait("blog.corner==='work'")
    click("#loftBack")
    wait("!blog.loft")
    click("#tools button:nth-child(2)")
    button("播放")
    wait("blog.playing")
    photo("musicNew")
    button("暂停")
    wait("!blog.playing")
    print(
        "Admin, drafts, publish, comments, public mail, reply and re-login passed", flush=True
    )
    t.close()
    assert not failures, failures
    if "--desktop" in sys.argv:
        browser.close()
        return
    t = visit(True)
    click(".introSeasons button:nth-child(4)")
    wait("blog.season===2")
    t.reload()
    wait("world.ready && blog.season===2")
    photo("mobileWelcome")
    click("#enter")
    click(".cat[aria-label=润万物小助手]")
    fill(".lakeChat textarea", "怎么给房主留言？")
    click(".lakeChat .composer button")
    wait("blog.lakeChat.length===2 && !blog.lakeBusy")
    photo("mobileChat")
    t.keyboard.press("Escape")
    click(".menu")
    click("#nav button:nth-child(5)")
    wait("!!blog.letters[0]?.reply")
    photo("mobileMail")
    t.keyboard.press("Escape")
    click(".menu")
    click("#nav button:nth-child(6)")
    assert t.get_by_text("3347556734@qq.com").is_visible() or t.wait_for_selector(".letter a")
    click("#loftBack")
    wait("!blog.loft")
    click(".cat[aria-label=阁楼]")
    click(".shelfBar button[aria-label=摄影相册]")
    t.locator(".photoSelect").tap()
    t.locator(".visitorMenu [data-value]:has-text('旅行')").tap()
    wait("blog.photoGroup==='旅行'")
    click(".photoTile")
    wait("!!blog.enlarged")
    photo("mobileAlbum")
    t.keyboard.press("Escape")
    click("#spaceClose")
    click("#loftBack")
    wait("!blog.loft")
    click("#tools button:nth-child(3)")
    click("#pop .seasonPicks button:nth-child(5)")
    wait("blog.season===3")
    photo("mobileSettings")
    t.keyboard.press("Escape")
    click(".menu")
    click("#nav button:nth-child(7)")
    fill('[aria-label="书房密码"]', key)
    click(".write")
    wait("blog.signed && !!blog.prefs")
    wait("!!blog.wireDesk.path")
    photo("mobileOwner")
    toggle = t.locator(".ownerTools a").bounding_box()
    with t.expect_popup() as tab:
        click(".ownerTools a")
    preview = tab.value
    preview.wait_for_function("world.ready && !!blog")
    exit_button = preview.locator(".previewToggle")
    box = exit_button.bounding_box()
    assert all(abs(toggle[k] - box[k]) < 3 for k in ("x", "y")), (toggle, box)
    with preview.expect_event("close", timeout=4000):
        preview.touchscreen.tap(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
    click(".ownerTools [aria-label='AI 助手']")
    wait("blog.locker==='ai' && !blog.busy")
    photo("mobileAI")
    click(".ownerMenu [aria-label='文章']")
    wait("blog.locker==='posts' && !blog.busy")
    click(".ownerMenu [aria-label=摄影相册]")
    wait("blog.locker==='album' && !blog.busy")
    check_actions("[data-resource]")
    t.locator(".uploadBar .groupPicker .fieldButton").tap()
    assert t.locator(".fieldMenu").evaluate("e=>getComputedStyle(e).animationName") == "none"
    t.locator(".fieldMenu [data-value]:has-text('旅行')").tap()
    assert t.locator(".uploadBar .groupField input").input_value() == "旅行"
    photo("mobileAccess")
    click(".sectionRules .accessButton[aria-label=摄影相册]")
    photo("mobilePermission")
    assert t.locator(".permissionMenu").evaluate("e=>getComputedStyle(e).animationName") == "none"
    rect = t.locator(".permissionMenu").bounding_box()
    assert rect["x"] >= 0 and rect["x"] + rect["width"] <= 390
    click(".ruleHeading b")
    assert not t.locator(".permissionMenu").count()
    access = t.locator("[data-resource] .accessButton").first
    choose(access, "owner")
    wait("!blog.resources('album').length && !blog.busy")
    choose(access, "public")
    wait("blog.resources('album').length===1 && !blog.busy")
    click(".ownerMenu [aria-label=文章]")
    wait("blog.locker==='posts' && !blog.busy")
    button("记生活")
    assert t.evaluate("blog.edit.category===2 && blog.edit.access==='owner'")
    picker = t.locator(".manuscript .groupPicker .fieldButton")
    picker.tap()
    t.locator(".fieldMenu [data-value]:has-text('山谷手记')").tap()
    assert t.locator(".manuscript .groupField input").input_value() == "山谷手记"
    assert t.evaluate("blog.dirty && blog.edit.folder==='山谷手记'")
    picker.tap()
    t.locator(".fieldMenu [data-value='']").tap()
    assert t.evaluate("blog.edit.folder===''")
    fill('[aria-label="文章标题"]', "旅途随记")
    fill('[aria-label="文章正文"]', "## 手机预览")
    wait("document.querySelector('.readingPane h2')?.textContent==='手机预览'")
    t.locator(".paneDivider").focus()
    t.keyboard.press("ArrowDown")
    wait("blog.splitRatio===53")
    photo("mobileEditor")
    for view in ["放大预览", "放大编辑"]:
        click(f'[aria-label="{view}"]')
        wait("!!blog.expandedPane")
        assert t.locator(".writingPane:visible").bounding_box()["height"] >= t.locator(".ownerMain").bounding_box()["height"] - 3
        click('[aria-label="恢复双栏"]:visible')
    button("保存草稿")
    wait("!!blog.edit.id && !blog.busy && !blog.dirty")
    assert t.evaluate(
        "document.querySelector('.ownerBody').scrollWidth<=document.querySelector('.ownerBody').clientWidth+1"
    ), t.evaluate(
        """Array.from(document.querySelectorAll('.ownerBody *')).filter(e=>e.getBoundingClientRect().right>380).map(e=>[e.tagName,e.className,e.getBoundingClientRect().right])"""
    )
    t.goto("http://127.0.0.1:18731/?check=1#admin")
    wait(
        "blog?.signed && window.document.querySelector('.owner') && blog.prefs && blog.stage==='admin'"
    )
    assert t.evaluate(
        "document.querySelector('.ownerBody').scrollWidth<=document.querySelector('.ownerBody').clientWidth+1"
    )
    assert not failures, failures
    print("Mobile settings, persistence, reader, album and cross-browser delivery passed")
    browser.close()


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as d:
        app = create_app(Path(d) / "isolated.sqlite3")
        app.state.model_directory = ROOT / "backend/data/models"
        srv = uvicorn.Server(
            uvicorn.Config(app, host="127.0.0.1", port=18731, log_level="error")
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
                audit(pw)
        finally:
            srv.should_exit = True
            thread.join(5)
