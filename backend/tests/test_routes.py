"""真实 HTTP 路由与 SQLite 集成测试。每个用例使用独立临时目录。"""

import secrets

import pytest
from fastapi.testclient import TestClient

from app.main import create_app
from app.database import get_db, DB


@pytest.fixture
def client(tmp_path):
    # 让本机初始化保护和真实浏览器一致，不跳过登录检查。
    from app.routers.auth import attempts

    attempts.clear()
    app = create_app(tmp_path / "test.db")
    with TestClient(app, base_url="http://127.0.0.1", client=("127.0.0.1", 4500)) as c:
        yield c


def login(c):
    key = secrets.token_urlsafe(20)
    assert c.post("/api/auth/login", json={"password": key}).status_code == 200
    return key


def test_auth(client):
    c = client
    assert c.get("/api/admin/posts").status_code == 401
    assert c.get("/api/admin/mail").status_code == 401
    assert c.patch("/api/admin/mail/1", json={"hidden": True}).status_code == 401
    assert c.post("/api/auth/login", json={"password": "bad"}).status_code == 422
    assert (
        c.post(
            "/api/auth/login",
            headers={"origin": "https://example.org"},
            json={"password": secrets.token_hex(20)},
        ).status_code
        == 403
    )
    key = login(c)
    assert c.get("/api/auth/me").json()["authenticated"]
    token = c.cookies.get("rw_session")
    c.post("/api/auth/logout")
    c.cookies.set("rw_session", token)
    assert c.get("/api/admin/comments").status_code == 401
    assert c.post("/api/auth/login", json={"password": key + "x"}).status_code == 401
    assert c.post("/api/auth/login", json={"password": key}).status_code == 200


def test_editor(client):
    c = client
    login(c)
    data = dict(title="今天的 ' 风", category=1, body="测试内容")
    base = "/api/admin/posts"
    n = c.post(base, json=data).json()["id"]
    url = f"{base}/{n}"
    comments = f"/api/posts/{n}/comments"
    assert all(r["id"] != n for r in c.get("/api/posts").json())
    assert c.post(comments, json={"text": "hi"}).status_code == 404
    assert c.put(url, json={**data, "published": True}).json()["version"] == 2
    assert c.put(url, json=data).status_code == 409
    assert c.get("/api/posts").json()[-1]["title"] == data["title"]
    msg = c.post(comments, json={"text": "好"}).json()
    assert c.get(comments).json() == []
    assert c.put("/api/admin/comments/" + str(msg["id"]) + "?hidden=false").status_code == 200
    assert c.get(comments).json() == [msg]
    assert c.put("/api/admin/comments/" + str(msg["id"]) + "?hidden=true").status_code == 200
    assert not c.get(comments).json()
    assert c.delete(url + "?version=2").status_code == 200
    assert not c.get("/api/admin/comments").json()


def test_mail(client):
    c = client
    for invalid in (
        {"pic": 4, "text": "hi"},
        {"pic": 2, "text": " "},
        {"pic": 0, "text": "hi", "reply": "x"},
    ):
        assert c.post("/api/mail", json=invalid).status_code == 422
    n = c.post("/api/mail", json={"text": "问候", "pic": 2}).json()["id"]
    login(c)
    url = f"/api/admin/mail/{n}"
    assert not c.get("/api/mail").json()
    assert c.patch(url, json={"reply": "谢谢", "approved": True}).status_code == 200
    assert c.patch(url, json={"hidden": True}).json()["reply"] == "谢谢"
    assert not c.get("/api/mail").json()
    assert c.get("/api/admin/mail").json()[0]["text"] == "问候"
    assert c.patch(url, json={"hidden": False}).status_code == 200
    assert c.get("/api/mail").json()[0]["reply"] == "谢谢"
    assert c.delete(url).status_code == 200
    assert not c.get("/api/mail").json()


def test_rollback(client):
    # 只在本用例里添加故意报错的接口，验证 yield 依赖在异常时回滚。
    @client.app.post("/fail")
    def fail(db: DB):
        db.execute("DELETE FROM posts")
        raise RuntimeError("模拟异常")

    total = len(client.get("/api/posts").json())
    with pytest.raises(RuntimeError):
        client.post("/fail")
    assert len(client.get("/api/posts").json()) == total > 0


def test_access_settings(client):
    c = client
    assert c.get("/docs").status_code == 403
    login(c)
    assert c.get("/docs").status_code == 200
    cfg = c.get("/api/admin/site").json()
    for feature in ("mail", "tech", "about", "music", "loft", "docs"):
        cfg["features"][feature] = "off"
    assert c.put("/api/admin/site", json=cfg).status_code == 200
    data = c.get("/api/site").json()
    assert "email" not in data
    assert not any(
        data["features"][x] for x in ("writeMail", "life", "album", "playlist", "skip", "docs")
    )
    assert c.get("/docs").status_code == 403
    assert c.get("/api/mail").status_code == 403
    assert c.post("/api/mail", json={"text": "test", "pic": 1}).status_code == 403
    assert all(x["category"] not in (1, 2, 3, 4, 7, 8) for x in c.get("/api/posts").json())
    assert c.get("/api/admin/mail").status_code == 200


def test_ownership_and_history(client):
    c = client
    login(c)
    cfg = c.get("/api/admin/site").json()
    base = "/api/admin/posts"
    args = {
        "title": "Python",
        "body": "# 章节",
        "folder": "课程",
        "category": 8,
        "published": True,
        "access": "public",
    }
    n = c.post(base, json=args).json()["id"]
    assert not c.get(base).json()[0]["published"]
    assert not any(p["id"] == n for p in c.get("/api/posts").json())
    args.update(category=1)
    assert c.put(base + "/" + str(n), json=args).status_code == 422
    n = c.post(base, json=args).json()["id"]
    url = base + "/" + str(n)
    assert c.put("/api/admin/autosaves/auto", json={"body": "单独保存"}).status_code == 200
    assert c.get("/api/posts").json()[-1]["body"] == "# 章节"
    cfg["groups"]["tech:课程"] = "owner"
    c.put("/api/admin/site", json=cfg)
    assert not any(p["id"] == n for p in c.get("/api/posts").json())
    assert c.get(f"/api/posts/{n}/comments").status_code == 404
    args.update(body="第二版")
    assert c.put(url, json=args).status_code == 200
    assert c.get(url + "/history").json()[0]["data"]["body"] == "# 章节"
    assert c.delete(url + "?version=2").status_code == 200
    assert c.post(url + "/recover").status_code == 200
    assert not c.get(base).json()[0]["published"]
    assert len(c.get(url + "/history").json()) == 2


def test_resource_and_restore(client):
    import io
    from PIL import Image

    c = client
    login(c)
    img = io.BytesIO()
    Image.new("RGB", (800, 450), "navy").save(img, "JPEG")
    r = c.post(
        "/api/admin/upload/album?folder=湖",
        files={"file": ("lake.jpg", img.getvalue(), "image/jpeg")},
    )
    url = "/api/files/" + str(r.json()["id"])
    assert c.get(url).status_code == 404
    assert c.get(url + "?private=1").status_code == 200
    row = c.get("/api/admin/resources").json()[0]
    row["access"] = "public"
    endpoint = "/api/admin/resources/" + str(row["id"])
    assert c.put(endpoint, json=row).is_success
    assert c.get(url + "?thumb=1").headers["content-type"] == "image/webp"
    assert c.get(url + "?download=1").status_code == 403
    cfg = c.get("/api/admin/site").json()
    cfg["groups"]["album:湖"] = "owner"
    assert c.put("/api/admin/site", json=cfg).is_success
    assert c.get(url + "?thumb=1").status_code == 404
    assert not c.get("/api/site").json()["resources"]
    name = c.post("/api/admin/backups").json()["name"]
    assert c.get("/api/admin/backups/" + name).content.startswith(b"PK")
    c.put(endpoint + "/trash?deleted=true")
    assert c.get(url + "?private=1").status_code == 404
    assert c.post("/api/admin/backups/" + name + "/restore").is_success
    assert len(c.get("/api/admin/backups").json()) == 2
    assert c.get(url + "?private=1").status_code == 200
    c.post("/api/auth/logout")
    assert c.get(url + "?private=1").status_code == 404


def test_resource_inline_access(client):
    c = client
    login(c)
    resource = dict(kind="work", title="书签", url="https://example.org", folder="工具")
    n = c.post("/api/admin/resources", json=resource).json()["id"]
    path = f"/api/admin/resources/{n}"
    access = path + "/access"
    assert c.patch(access, json={"access": "public", "title": "覆盖"}).status_code == 422
    assert c.patch(access, json={"access": "off"}).status_code == 422
    assert c.patch(access, json={"access": "inherit"}).status_code == 422
    for level in ("public", "owner"):
        assert c.patch(access, json={"access": level}).json() == {"access": level}
        current = c.get("/api/admin/resources").json()[0]
        assert all(current[k] == v for k, v in resource.items())
        assert bool(c.get("/api/site").json()["resources"]) == (level != "owner")
    c.put(path + "/trash?deleted=true")
    assert c.patch(access, json={"access": "public"}).status_code == 404
    c.post("/api/auth/logout")
    assert c.patch(access, json={"access": "public"}).status_code == 401


def test_private_learning(client):
    c = client
    login(c)
    data = c.post(
        "/api/admin/upload/study", files={"file": ("course.md", "## 小节", "text/markdown")}
    ).json()
    n = data["id"]
    assert c.patch(
        f"/api/admin/resources/{n}/access", json={"access": "public"}
    ).status_code == 404
    url = f"/api/admin/study/{n}/read"
    assert "<h2>小节" in c.get(url).json()["html"]
    assert c.get(f"/api/files/{n}").status_code == 404
    assert c.get(f"/api/files/{n}?private=1").is_success
    assert (
        c.post("/api/admin/import", files={"file": ("README.html", "<h1>Hi</h1>", "text/html")})
        .json()["body"]
        .startswith("# Hi")
    )
    c.post("/api/auth/logout")
    assert c.get(url).status_code == 401
    assert c.get(f"/api/files/{n}?private=1").status_code == 404


def test_ai_offline(client, monkeypatch):
    c = client
    login(c)
    monkeypatch.delenv("RAINWAVE_AI_KEY", raising=False)
    assert not c.get("/api/admin/ai").json()["ready"]
    assert c.post("/api/admin/ai", json={"text": "hello"}).status_code == 503
    for k in ("KEY", "URL", "MODEL"):
        monkeypatch.setenv("RAINWAVE_AI_" + k, "offline")

    class LocalReply:
        def raise_for_status(self):
            pass

        def json(self):
            return {"choices": [{"message": {"content": "本地模拟回复"}}]}

    monkeypatch.setattr("app.routers.house.httpx2.post", lambda *a, **kwargs: LocalReply())
    row = c.post("/api/admin/ai", json={"text": "hello"}).json()
    assert row["reply"] == "本地模拟回复"
    assert len(c.get("/api/admin/ai").json()["chats"][0]["messages"]) == 2
    assert c.delete("/api/admin/ai/" + str(row["id"])).is_success


def test_quick_access(client):
    c = client
    login(c)
    base = "/api/admin/posts"
    body = dict(title="可见范围", category=1, body="原始正文")

    def create(**extra):
        n = c.post(base, json={**body, **extra}).json()["id"]
        return f"{base}/{n}/access"

    def change(url, access, version=1):
        return c.patch(url, json=dict(access=access, version=version))

    draft = create()
    assert c.get(base).json()[0]["access"] == "public"
    assert change(draft, "inherit").status_code == 422
    assert change(draft, "public").is_success
    assert not c.get(base).json()[0]["published"]
    url = create(published=True)
    assert change(url, "owner").is_success
    assert all(p["title"] != body["title"] for p in c.get("/api/posts").json())
    assert change(url, "public").status_code == 409
    assert change(url, "public", 2).is_success
    assert c.get("/api/posts").json()[-1]["body"] == body["body"]
    assert change(create(category=8), "public").status_code == 409
    c.post("/api/auth/logout")
    assert change(url, "owner", 3).status_code == 401


def test_scoped_rules_and_retired_media(client):
    c = client
    login(c)
    endpoint = "/api/admin/site/rule"
    for scope, key in [("features", "tech"), ("groups", "album:生活")]:
        assert c.patch(endpoint, json=dict(scope=scope, key=key, value="owner")).is_success
    assert not c.get("/api/site").json()["features"]["tech"]
    assert c.get("/api/admin/site").json()["groups"]["album:生活"] == "owner"
    for kind in ("video", "background"):
        assert (
            c.post("/api/admin/upload/" + kind, files={"file": ("x.mp4", b"file")}).status_code
            == 422
        )
        assert (
            c.post("/api/admin/resources", json=dict(kind=kind, title="x")).status_code == 422
        )
    assert "video" not in c.get("/api/site").json()["features"]
    assert (
        c.patch(endpoint, json=dict(scope="features", key="study", value="public")).status_code
        == 422
    )


def test_visitor_assistant(client, monkeypatch):
    c = client
    login(c)
    for keyword, category, access in [
        ("未公开口令", 1, "owner"),
        ("学习笔记内容", 8, "public"),
        ("可见例子", 1, "public"),
    ]:
        assert c.post(
            "/api/admin/posts",
            json=dict(
                title="金鱼" + keyword,
                body="金鱼" + keyword,
                category=category,
                access=access,
                published=True,
            ),
        ).is_success
    captured = []

    def model(req, system, lines, limit):
        captured.append(system)
        return "一条回复"

    monkeypatch.setattr("app.routers.assistant.ready", lambda req: True)
    monkeypatch.setattr("app.routers.assistant.generate", model)
    r = c.post("/api/assistant", json={"text": "金鱼"}).json()
    assert r["mode"] == "local" and r["sources"][0]["title"] == "金鱼可见例子"
    assert "学习笔记内容" not in captured[0] and "未公开口令" not in captured[0]
    assert c.get("/api/admin/ai").json()["chats"] == []
    assert (
        c.post("/api/assistant", json={"text": "你好，用一句话介绍你自己。"}).json()["sources"]
        == []
    )
    assert (
        len(c.post("/api/assistant", json={"text": "推荐一篇技术文章"}).json()["sources"]) == 1
    )
    assert (
        c.post(
            "/api/assistant",
            json={"text": "test", "history": [dict(role="system", content="x")]},
        ).status_code
        == 422
    )
    for k in ["tech", "writeMail"]:
        c.patch("/api/admin/site/rule", json=dict(scope="features", key=k, value="owner"))
    assert not c.post("/api/assistant", json={"text": "金鱼"}).json()["sources"]
    assert "可见例子" not in captured[-1]
    assert (
        "暂时没有开放投递"
        in c.post("/api/assistant", json={"text": "怎么留言"}).json()["reply"]
    )
    c.patch("/api/admin/site/rule", json=dict(scope="features", key="assistant", value="off"))
    assert c.post("/api/assistant", json={"text": "你好"}).status_code == 403
    assert "assistantMode" not in c.get("/api/site").json()
    assert c.get("/api/admin/ai").is_success


def test_assistant_rate_limit(client):
    for i in range(10):
        assert client.post("/api/assistant", json={"text": "怎么留言"}).is_success
    assert client.post("/api/assistant", json={"text": "怎么留言"}).status_code == 429


def test_reader_rechecks_permission(client):
    c = client
    post = c.get("/api/posts").json()[0]
    assert "html" not in post
    url = f"/api/posts/{post['id']}/rendered"
    assert c.get(url).json()["html"]
    login(c)
    assert c.patch("/api/admin/site/rule", json={"scope":"features","key":"articles","value":"owner"}).is_success
    assert c.get(url).status_code == 404


def test_production_requires_owner(tmp_path, monkeypatch):
    monkeypatch.setenv("RAINWAVE_PRODUCTION", "1")
    with pytest.raises(RuntimeError, match="初始化"):
        with TestClient(create_app(tmp_path / "empty.db"), base_url="https://rainwave.top"):
            pass


def test_legacy_access_still_respects_parent(client):
    import sqlite3

    login(client)
    with sqlite3.connect(client.app.state.database) as db:
        item = db.execute(
            "INSERT INTO posts(title,body,category,day,published,access) "
            "VALUES ('旧内容','正文',1,'12.21',1,'inherit')"
        ).lastrowid
    assert client.get("/api/admin/posts").json()[0]["access"] == "public"
    for level in ("owner", "public"):
        assert client.patch("/api/admin/site/rule", json={
            "scope": "features", "key": "tech", "value": level
        }).is_success
        posts = client.get("/api/posts").json()
        assert any(p["id"] == item for p in posts) == (level == "public")
