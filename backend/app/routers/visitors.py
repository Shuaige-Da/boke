"""明信片和文章评论。访客提交，管理员可回复、隐藏或移除。"""

from datetime import date

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict, Field

from ..database import DB
from .auth import Admin
from ..policy import require, config, visible_post

router = APIRouter(prefix="/api", tags=["读者互动"])


class Message(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    text: str = Field(min_length=1, max_length=160)


class Postcard(Message):
    name: str = Field(default="", max_length=14)
    pic: int = Field(ge=0, le=3)


class Correction(BaseModel):
    # PATCH 只修改传来的字段。未提供的 reply 不会清空已有回复。
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    reply: str | None = Field(default=None, max_length=160)
    hidden: bool | None = None
    approved: bool | None = None


@router.get("/mail", summary="列出公开明信片")
def public_mail(db: DB):
    require(config(db), "mail")
    return [
        dict(row)
        for row in db.execute(
            "SELECT * FROM mail WHERE hidden=0 AND approved=1 ORDER BY id DESC"
        )
    ]


@router.post("/mail", status_code=201, summary="投递明信片，审核后公开")
def send_mail(letter: Postcard, db: DB):
    require(config(db), "writeMail")
    # 访客模型中没有 reply 或 hidden，不能替博主写回信。
    row = db.execute(
        "INSERT INTO mail(name,text,pic,date) VALUES(?,?,?,?) RETURNING *",
        (letter.name or "湖边旅人", letter.text, letter.pic, date.today().strftime("%Y.%m.%d")),
    ).fetchone()
    return dict(row)


@router.get("/admin/mail", summary="书房信箱，包括已隐藏的来信")
def mailbox(db: DB, admin: Admin):
    return [dict(row) for row in db.execute("SELECT * FROM mail ORDER BY id DESC")]


@router.patch("/admin/mail/{letter_id}", summary="回复或改变可见性")
def update_mail(letter_id: int, change: Correction, db: DB, admin: Admin):
    # 路径决定改哪一封信，JSON 决定改什么。COALESCE 取第一个非空参数，
    # 因而只传 hidden 时会保留回信。False 对 SQLite 是 0，并非 NULL。
    row = db.execute(
        "UPDATE mail SET reply=coalesce(?,reply),hidden=coalesce(?,hidden),approved=coalesce(?,approved) "
        "WHERE id=? RETURNING *",
        (change.reply, change.hidden, change.approved, letter_id),
    ).fetchone()
    if row is None:
        raise HTTPException(404, "没有找到这封信")
    return dict(row)


@router.delete("/admin/mail/{letter_id}", summary="删除明信片")
def delete_mail(letter_id: int, db: DB, admin: Admin):
    if not db.execute("DELETE FROM mail WHERE id=?", (letter_id,)).rowcount:
        raise HTTPException(404, "没有找到这封信")
    return {"deleted": letter_id}


@router.get("/posts/{post_id}/comments", summary="只读取公开文章的评论")
def comments(post_id: int, db: DB):
    require(config(db), "comments")
    visible_post(db, post_id)
    # 即使知道旧文章的 ID，文章转回草稿后也无法借评论接口查看内容。
    rows = db.execute(
        "SELECT c.id,c.text FROM comments c JOIN posts p ON c.post_id=p.id "
        "WHERE p.id=? AND p.published=1 AND c.hidden=0 AND c.approved=1 ORDER BY c.id DESC",
        (post_id,),
    )
    return [dict(row) for row in rows]


@router.post("/posts/{post_id}/comments", status_code=201, summary="发表文章评论")
def comment(post_id: int, message: Message, db: DB):
    require(config(db), "writeComments")
    visible_post(db, post_id)
    # 条件插入把检查发布状态和写入评论合并成一条原子语句。
    result = db.execute(
        "INSERT INTO comments(post_id,text) SELECT id,? FROM posts WHERE id=? AND published=1",
        (message.text, post_id),
    )
    if not result.rowcount:
        raise HTTPException(404, "文章未公开")
    return {"id": result.lastrowid, "text": message.text}


@router.get("/admin/comments", summary="查看评论和对应文章标题")
def all_comments(db: DB, admin: Admin):
    rows = db.execute(
        "SELECT c.*,p.title FROM comments c JOIN posts p ON c.post_id=p.id WHERE p.deleted=0 ORDER BY c.id DESC"
    )
    return [dict(row) for row in rows]


@router.put("/admin/comments/{comment_id}", summary="切换评论可见性")
def moderate(comment_id: int, hidden: bool, db: DB, admin: Admin):
    if not db.execute(
        "UPDATE comments SET hidden=?,approved=1 WHERE id=?", (hidden, comment_id)
    ).rowcount:
        raise HTTPException(404, "该评论不存在")
    return {"hidden": hidden}


@router.delete("/admin/comments/{id}")
def remove_comment(id: int, db: DB, admin: Admin):
    db.execute("DELETE FROM comments WHERE id=?", (id,))
    return {"deleted": id}
