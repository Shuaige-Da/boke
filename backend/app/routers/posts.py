"""文章与草稿共用一张表，通过 published 区分是否可见。"""

import json
from datetime import date
from typing import Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict, Field

from ..database import DB
from ..policy import access_record, readable, config, visible_post
from .library import Access, markdown
from .auth import Admin

router = APIRouter(prefix="/api", tags=["文章与草稿"])


class Article(BaseModel):
    """草稿与正式内容共用校验模型，学习专栏固定为房主私有。"""

    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    title: str = Field(min_length=1, max_length=200)
    body: str = Field(max_length=500000)
    category: Literal[1, 2, 3, 4, 6, 7, 8, 9]
    published: bool = False
    version: int = Field(default=1, ge=1)
    folder: str = Field(default="", max_length=90)
    access: Access = "public"
    summary: str = Field(default="", max_length=1000)
    tags: str = Field(default="", max_length=500)
    slug: str = Field(default="", max_length=160, pattern=r"^[\w-]*$")
    cover: int = 0
    position: int = 0

    def values(self, db, id=0):
        if self.published and not self.body:
            raise HTTPException(422, "发布前请写入正文")
        if (
            self.slug
            and db.execute(
                "SELECT 1 FROM posts WHERE slug=? AND id<>?", (self.slug, id)
            ).fetchone()
        ):
            raise HTTPException(409, "文章别名重复")
        data = self.model_dump(exclude={"version"})
        if self.category in (4, 8):
            data.update(access="owner", published=False)
        if self.category == 3:
            data.update(category=2)
        return data


@router.get("/posts", summary="只返回允许游客读取的内容")
def published_posts(db: DB):
    cfg = config(db)
    return [
        access_record(p)
        for p in db.execute("SELECT * FROM posts WHERE published=1 AND deleted=0 ORDER BY id")
        if readable(cfg, p)
    ]


@router.get("/posts/{id}/rendered", summary="打开文章时按需排版")
def render_post(id: int, db: DB):
    # 站内搜索沿用原文。阅读时再次检查权限，只为当前文章生成 HTML。
    post = visible_post(db, id)
    return {"html": markdown(post["body"]), "version": post["version"]}


@router.get("/admin/posts")
def all_posts(db: DB, admin: Admin):
    return [access_record(r) for r in db.execute("SELECT * FROM posts ORDER BY id DESC")]


@router.post("/admin/posts", status_code=201, summary="新建草稿或发布文章")
def create_post(article: Article, db: DB, admin: Admin):
    # 字段名来自固定模型，值由 SQLite 参数绑定。草稿不会进入公开列表。
    values = article.values(db)
    values["day"] = date.today().strftime("%m.%d")
    sql = (
        "INSERT INTO posts("
        + ",".join(values)
        + ") VALUES("
        + ",".join("?" for _ in values)
        + ")"
    )
    result = db.execute(sql, list(values.values()))
    return {"id": result.lastrowid, "version": 1}


def snapshot(db, id, version):
    # 先拿写锁，再比对版本。后续更新失败时快照也一起回滚。
    db.execute("UPDATE posts SET version=version WHERE id=?", (id,))
    row = db.execute("SELECT * FROM posts WHERE id=? AND version=?", (id, version)).fetchone()
    if not row:
        raise HTTPException(409, "其他窗口已修改这篇文章，请先另存正文再刷新")
    db.execute(
        "INSERT INTO revisions(post_id,payload) VALUES(?,?)",
        (id, json.dumps(dict(row), ensure_ascii=False)),
    )


@router.put("/admin/posts/{post_id}")
def update_post(post_id: int, article: Article, db: DB, admin: Admin):
    snapshot(db, post_id, article.version)
    # 私人学习笔记始终留在书房，避免改分类时把一整篇笔记发布出去。
    previous = db.execute("SELECT category FROM posts WHERE id=?", (post_id,)).fetchone()
    if (previous["category"] == 8) != (article.category == 8):
        raise HTTPException(422, "学习笔记和公开文章不能互相转换")
    values = article.values(db, post_id)
    db.execute(
        "UPDATE posts SET "
        + ",".join(k + "=?" for k in values)
        + ",version=version+1 WHERE id=?",
        (*values.values(), post_id),
    )
    return {"id": post_id, "version": article.version + 1}


class AccessChange(BaseModel):
    # 单独校验权限字段，避免从列表操作时意外更新正文或发布草稿。
    model_config = ConfigDict(extra="forbid")
    version: int = Field(ge=1)
    access: Access


@router.patch("/admin/posts/{post_id}/access", summary="在文章列表修改单篇可见范围")
def update_access(post_id: int, change: AccessChange, db: DB, admin: Admin):
    # 复用正文编辑时的版本校验与历史记录，冲突时整个事务回滚。
    snapshot(db, post_id, change.version)
    result = db.execute(
        "UPDATE posts SET access=?,version=version+1 WHERE id=? AND deleted=0 AND category NOT IN (4,8)",
        (change.access, post_id),
    )
    if not result.rowcount:
        raise HTTPException(409, "该条目无法修改公开范围")
    return {"version": change.version + 1, "access": change.access}


@router.delete("/admin/posts/{post_id}")
def delete_post(post_id: int, version: int, db: DB, admin: Admin):
    snapshot(db, post_id, version)
    db.execute("UPDATE posts SET deleted=1,version=version+1 WHERE id=?", (post_id,))
    return {"deleted": post_id}


@router.post("/admin/posts/{post_id}/recover")
def recover(post_id: int, db: DB, admin: Admin):
    db.execute(
        "UPDATE posts SET deleted=0,published=0,version=version+1 WHERE id=? AND deleted=1",
        (post_id,),
    )
    return {"ok": True}


@router.get("/admin/posts/{post_id}/history")
def history(post_id: int, db: DB, admin: Admin):
    return [
        dict(stamp=r["stamp"], data=access_record(json.loads(r["payload"])))
        for r in db.execute(
            "SELECT * FROM revisions WHERE post_id=? ORDER BY id DESC", (post_id,)
        )
    ]


@router.get("/admin/autosaves")
def drafts(db: DB, admin: Admin):
    return [
        dict(key=r["key"], stamp=r["stamp"], data=access_record(json.loads(r["payload"])))
        for r in db.execute("SELECT * FROM autosaves ORDER BY stamp DESC")
    ]


@router.put("/admin/autosaves/{key}")
def autosave(key: str, data: dict, db: DB, admin: Admin):
    # 自动保存独立于已发布版本，写一半的文章不会影响读者。
    if data:
        db.execute(
            "INSERT OR REPLACE INTO autosaves(key,payload) VALUES(?,?)",
            (key, json.dumps(data, ensure_ascii=False)),
        )
    else:
        db.execute("DELETE FROM autosaves WHERE key=?", (key,))
    return {"saved": True}
