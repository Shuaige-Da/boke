"""书房工具。快照只含业务数据和媒体，不导出密码、会话或环境变量。"""

import json, os, re, zipfile, uuid, shutil
from datetime import datetime
from pathlib import Path
from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
import httpx2
from .auth import Admin
from ..database import DB
from .library import directory
from ..inference import ready, generate, reply_html

router = APIRouter(prefix="/api/admin", tags=["房主工具"])
TABLES = ["posts", "revisions", "autosaves", "mail", "comments", "resources", "chats", "events"]


def folder(req):
    p = req.app.state.database.parent / "snapshots"
    p.mkdir(exist_ok=True)
    return p


def archive(req, name):
    if not re.fullmatch(r"[0-9]{8}-[0-9]{6}-[a-f0-9]{8}\.zip", name):
        raise HTTPException(404)
    path = folder(req) / name
    if not path.is_file():
        raise HTTPException(404)
    return path


def snapshot(req, db):
    # 事务内一次性取业务表，磁盘上的媒体采用不可变文件名。
    info = {t: [dict(r) for r in db.execute("SELECT * FROM " + t)] for t in TABLES}
    cfg = db.execute("SELECT value FROM meta WHERE key='config'").fetchone()
    name = datetime.now().strftime("%Y%m%d-%H%M%S-") + uuid.uuid4().hex[:8] + ".zip"
    dest = folder(req) / name
    with zipfile.ZipFile(dest.with_suffix(".part"), "w") as z:
        z.writestr(
            "data.json",
            json.dumps(dict(tables=info, config=cfg[0] if cfg else None), ensure_ascii=False),
            compress_type=zipfile.ZIP_DEFLATED,
        )
        for r in info["resources"]:
            if r["file"]:
                for f in directory(req).glob(r["file"] + "*"):
                    z.write(f, "media/" + f.name)
    dest.with_suffix(".part").rename(dest)
    return name


@router.get("/backups")
def backups(request: Request, admin: Admin):
    return [
        dict(name=f.name, size=f.stat().st_size)
        for f in sorted(folder(request).glob("*.zip"), reverse=True)
    ]


@router.post("/backups")
def backup(request: Request, db: DB, admin: Admin):
    db.execute("BEGIN IMMEDIATE")
    return {"name": snapshot(request, db)}


@router.get("/backups/{name}")
def download(name: str, request: Request, admin: Admin):
    return FileResponse(archive(request, name), filename=name)


@router.post("/backups/{name}/restore")
def restore(name: str, request: Request, db: DB, admin: Admin):
    # 只接收由本机服务生成的快照名。还原前保留当前状态，异常自动回滚。
    path = archive(request, name)
    db.execute("BEGIN IMMEDIATE")
    safety = snapshot(request, db)
    with zipfile.ZipFile(path) as z:
        data = json.loads(z.read("data.json"))
        for f in z.namelist():
            if re.fullmatch(r"media/[a-f0-9]{32}(?:\.webp|\.thumb)?", f):
                target = directory(request) / Path(f).name
                if not target.exists():
                    # 单个文件可达 256 MB。分块解压，校验成功后再替换目标。
                    temp = target.with_suffix(target.suffix + ".part")
                    try:
                        with z.open(f) as src, temp.open("wb") as dst:
                            shutil.copyfileobj(src, dst, length=256 * 1024)
                        temp.replace(target)
                    finally:
                        temp.unlink(missing_ok=True)
        for table in reversed(TABLES):
            db.execute("DELETE FROM " + table)
        for table in TABLES:
            columns = [r["name"] for r in db.execute("PRAGMA table_info(" + table + ")")]
            sql = "INSERT INTO " + table + " VALUES(" + ",".join("?" for _ in columns) + ")"
            db.executemany(sql, ([r[k] for k in columns] for r in data["tables"][table]))
        db.execute("DELETE FROM meta WHERE key='config'")
        if data["config"]:
            db.execute("INSERT INTO meta VALUES('config',?)", (data["config"],))
    return {"safety": safety}


class Prompt(BaseModel):
    text: str = Field(min_length=1, max_length=50000)
    chat: int = 0


def remote_ready():
    return all(os.getenv("RAINWAVE_AI_" + k) for k in ("URL", "MODEL", "KEY"))


@router.get("/ai")
def conversations(db: DB, admin: Admin, request: Request):
    remote = remote_ready()
    local = ready(request)
    return dict(
        ready=remote or local,
        model=os.getenv("RAINWAVE_AI_MODEL") if remote else "Qwen3 · 0.6B" if local else "",
        provider="remote" if remote else "local" if local else "none",
        visitorLocal=local,
        chats=[
            dict(
                id=r["id"],
                title=r["title"],
                messages=[
                    dict(m, html=reply_html(m["content"])) if m["role"] == "assistant" else m
                    for m in json.loads(r["messages"])
                ],
            )
            for r in db.execute("SELECT * FROM chats ORDER BY id DESC")
        ],
    )


@router.delete("/ai/{id}")
def remove(id: int, db: DB, admin: Admin):
    db.execute("DELETE FROM chats WHERE id=?", (id,))
    return {"ok": True}


@router.post("/ai")
def assistant(data: Prompt, db: DB, admin: Admin, request: Request):
    # 地址、模型及密钥从服务进程环境读取，前端只提交房主主动选择的内容。
    url, model, key = [os.getenv("RAINWAVE_AI_" + k) for k in ("URL", "MODEL", "KEY")]
    if not (remote_ready() or ready(request)):
        raise HTTPException(503, "请先在本机设置 AI 服务参数")
    row = db.execute("SELECT * FROM chats WHERE id=?", (data.chat,)).fetchone()
    history = json.loads(row["messages"]) if row else []
    history.append({"role": "user", "content": data.text})
    if not remote_ready():
        reply = generate(
            request,
            "你是 RainWave 的私人写作助手。使用中文简洁直接回答，按用户要求生成摘要、润色文章、解释技术或协助学习。保留原文事实，不能捏造数据。",
            history,
            limit=768,
        )
    else:
        try:
            result = httpx2.post(
                url,
                headers={"Authorization": "Bearer " + key},
                json={"model": model, "messages": history[-12:]},
                timeout=90,
                proxy=os.getenv("RAINWAVE_AI_PROXY") or None,
                trust_env=False,
            )
            result.raise_for_status()
            reply = result.json()["choices"][0]["message"]["content"]
            if not isinstance(reply, str):
                raise ValueError()
        except Exception:
            raise HTTPException(502, "模型暂时不可用，请检查服务配置后重试") from None
    history.append({"role": "assistant", "content": reply})
    payload = json.dumps(history, ensure_ascii=False)
    if row:
        db.execute("UPDATE chats SET messages=? WHERE id=?", (payload, data.chat))
        id = data.chat
    else:
        id = db.execute(
            "INSERT INTO chats(title,messages) VALUES(?,?)", (data.text[:24], payload)
        ).lastrowid
    return {"id": id, "reply": reply}


@router.get("/logs")
def logs(db: DB, admin: Admin):
    return [dict(x) for x in db.execute("SELECT * FROM events ORDER BY id DESC LIMIT 100")]
