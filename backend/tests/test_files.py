"""私人文件库边界、断点续传与完整性测试。"""

from hashlib import sha256
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.main import create_app
from app.routers.auth import attempts

URL = "/api/admin/files"
MB = 1024 * 1024


@pytest.fixture
def owner(tmp_path):
    attempts.clear()
    with TestClient(
        create_app(tmp_path / "private.db"),
        base_url="http://127.0.0.1",
        client=("127.0.0.1", 4501),
    ) as c:
        assert c.post(
            "/api/auth/login", json={"password": "test-files-local"}
        ).is_success
        yield c


def upload(name, *parts):
    return dict(
        name=name,
        size=sum(map(len, parts)),
        hashes=[sha256(p).hexdigest() for p in parts],
    )


def test_private_and_limits(owner):
    c = owner
    assert c.get(URL).json()["limit"] == 500
    assert c.put(URL + "/limit", json={"mb": 0}).status_code == 422
    assert c.put(URL + "/limit", json={"mb": 16385}).status_code == 422
    assert c.put(URL + "/limit", json={"mb": 1}).is_success
    assert c.get(URL).json()["limit"] == 1
    assert c.post(URL, json=upload("视频.7z", b"x" * MB, b"1")).status_code == 413
    for name in ["../oops.zip", "C:\\a.docx", "oops.exe", "a\r\n.zip"]:
        assert c.post(URL, json=upload(name, b"x")).status_code == 422
    item = upload("文件.7z", b"x" * MB)
    key = c.post(URL, json=item).json()["id"]
    assert c.put(f"{URL}/parts/{key}/0", content=b"x" * MB).is_success
    assert "文件.7z" not in c.get("/api/site").text
    c.post("/api/auth/logout")
    assert c.get(URL).status_code == c.post(URL, json=item).status_code == 401
    assert c.get(f"{URL}/{key}/hashes").status_code == 401
    assert (
        c.get(f"{URL}/{key}/download", headers={"range": "bytes=2-"}).status_code == 401
    )
    assert c.put(URL + "/limit", json={"mb": 2}).status_code == 401
    assert c.put(f"{URL}/parts/{key}/0", content=b"x").status_code == 401
    assert c.delete(f"{URL}/{key}").status_code == 401


def test_resume_and_integrity(owner):
    c = owner
    head, tail = b"m" * MB, b"last"
    meta = upload("文档 1.ZIP", head, tail)
    key = c.post(URL, json=meta).json()["id"]
    url = f"{URL}/{key}/download"
    part = f"{URL}/parts/{key}/"
    assert c.put(part + "0", content=head + b"1").status_code == 413
    assert c.put(part + "2", content=tail).status_code == 422
    assert c.put(part + "1", content=b"xxxx").status_code == 422
    assert c.put(part + "1", content=tail).is_success
    assert c.put(part + "1", content=tail).is_success
    assert c.get(url).status_code == 409
    assert c.get(URL).json()["files"][0]["received"] == 1
    assert c.post(URL, json=meta).json() == {"id": key, "saved": [1], "existing": True}
    assert c.put(URL + "/limit", json={"mb": 1}).is_success
    assert c.put(part + "0", content=head).status_code == 413
    assert c.put(URL + "/limit", json={"mb": 2}).is_success
    assert c.put(part + "0", content=head).is_success
    assert c.get(url).content == head + tail
    assert c.get(url, headers={"range": "bytes=-4"}).content == tail
    assert c.get(url, headers={"range": "bytes=9999999-"}).status_code == 416
    headers = c.head(url).headers
    assert headers["accept-ranges"] == "bytes"
    assert headers["content-disposition"].startswith("attachment")
    assert headers["cache-control"] == "no-store"
    assert c.post(URL, json=meta).json()["saved"] == [0, 1]
    another = c.post(URL, json=upload(meta["name"], head, b"else")).json()
    assert another["id"] != key and another["saved"] == []
    path = Path(c.get(URL).json()["directory"]) / key
    assert path.read_bytes() == head + tail
    assert c.delete(f"{URL}/{key}").is_success
    assert not path.exists() and c.get(url).status_code == 404
    assert c.delete(f"{URL}/{another['id']}").is_success
    assert c.get(URL).json()["files"] == []


def test_empty_document(owner):
    file_id = owner.post(URL, json=upload("空文档.txt")).json()["id"]
    res = owner.get(f"{URL}/{file_id}/download")
    assert res.is_success and res.content == b""


def test_server_files_are_live(owner, tmp_path):
    c = owner
    root = Path(c.get(URL).json()["directory"])
    sub = root / "资料"
    sub.mkdir()
    path = sub / "报告 & 1.bin"
    head, tail = b"Z" * MB, b"end"
    path.write_bytes(head + tail)
    (root / path.name).write_bytes(b"another")
    (sub / ".hidden").touch()
    assert c.put(URL + "/limit", json={"mb": 1}).is_success
    rows = {r["relative"]: r for r in c.get(URL).json()["files"]}
    assert len(rows) == 3 and "资料/.hidden" in rows
    row = rows["资料/" + path.name]
    assert row["external"] and row["parts"] == row["received"] == 2
    assert Path(row["path"]) == path and row["name"] == path.name
    item = URL + "/" + row["id"]
    assert c.get(item + "/hashes").json() == upload(path.name, head, tail)["hashes"]
    assert c.get(item + "/download").content == head + tail
    result = c.get(item + "/download", headers={"range": "bytes=-3"})
    assert result.status_code == 206 and result.content == tail
    assert c.head(item + "/download").headers["content-length"] == str(MB + 3)
    path.write_bytes(b"changed")
    assert c.delete(item).status_code == 409 and path.exists()
    assert c.get(item + "/download").status_code == 409
    renamed = path.rename(sub / "新文件")
    current = next(r for r in c.get(URL).json()["files"] if r["name"] == renamed.name)
    assert current["size"] == 7
    assert c.delete(URL + "/" + current["id"]).is_success
    assert not renamed.exists() and (root / path.name).exists()
    (root / path.name).unlink()
    assert [x["name"] for x in c.get(URL).json()["files"]] == [".hidden"]
    assert c.get(item + "/download").status_code == 404
    c.post("/api/auth/logout")
    hidden = URL + "/" + rows["资料/.hidden"]["id"]
    assert c.get(hidden + "/download").status_code == 401
    assert c.get(hidden + "/hashes").status_code == 401
    assert c.delete(hidden).status_code == 401
    assert (sub / ".hidden").exists()


def test_removed_upload_can_be_reuploaded(owner):
    c = owner
    root = Path(c.get(URL).json()["directory"])
    meta = upload("附件.pdf", b"abc")
    key = c.post(URL, json=meta).json()["id"]
    (row,) = c.get(URL).json()["files"]
    assert row["id"] == key and not row["external"] and row["received"] == 0
    (root / key).unlink()
    assert c.get(URL).json()["files"] == []
    assert c.get(f"{URL}/{key}/hashes").status_code == 404
    new = c.post(URL, json=meta).json()["id"]
    assert new != key
    assert c.put(f"{URL}/parts/{new}/0", content=b"abc").is_success
    (root / new).unlink()
    assert c.post(URL, json=meta).json()["existing"] is False


def test_links_not_followed(owner, tmp_path):
    c = owner
    root = Path(c.get(URL).json()["directory"])
    private = tmp_path / "outside"
    private.write_bytes(b"private")
    (root / "hardlink").hardlink_to(private)
    assert c.get(URL).json()["files"] == []
    path = root / "sample"
    path.write_bytes(b"example")
    old = c.get(URL).json()["files"][0]["id"]
    path.unlink()
    try:
        path.symlink_to(private)
    except OSError:
        pytest.skip("Windows development mode or symlink privilege required")
    (root / "loop").symlink_to(tmp_path, target_is_directory=True)
    assert c.get(URL + "/" + old + "/download").status_code in (404, 409)
    assert c.delete(URL + "/" + old).status_code in (404, 409)
    assert c.get(URL).json()["files"] == []
    assert private.read_bytes() == b"private"
