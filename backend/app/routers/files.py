"""房主文件库。合并后台上传记录和服务器目录中的独立文件。"""

import hashlib
import os
import re
import shutil
import uuid
from typing import Annotated

from fastapi import APIRouter, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, Field
from starlette.requests import ClientDisconnect

from ..database import DB
from .auth import Admin
from .file_scan import CheckedDownload, disk_file, regular, scan, unlink_disk_file

router = APIRouter(prefix="/api/admin/files", tags=["文件管理"])
PART = 1024 * 1024
MAX_MB = 16384
EXTENSIONS = (
    "zip 7z rar tar gz tgz bz2 xz zst cab iso "
    "pdf doc docx docm dot dotx xls xlsx xlsm xlsb ppt pptx pptm pps ppsx "
    "wps et dps odt ods odp odg pages numbers key rtf csv tsv txt md markdown "
    "html htm xml json yaml yml log tex epub mobi azw3 djvu ofd xps vsd vsdx "
    "png jpg jpeg webp gif svg bmp tif tiff heic mp3 wav mp4 mov"
).split()


class Limit(BaseModel):
    mb: int = Field(strict=True, ge=1, le=MAX_MB)


class Upload(BaseModel):
    name: str = Field(min_length=1, max_length=255)
    size: int = Field(strict=True, ge=0, le=MAX_MB * PART)
    hashes: list[Annotated[str, Field(pattern=r"^[0-9a-f]{64}$")]] = Field(
        max_length=MAX_MB
    )


def directory(request):
    path = request.app.state.database.parent.resolve() / "files"
    if path.is_symlink() or path.is_junction():
        raise HTTPException(409, "文件库目录不能是链接")
    path.mkdir(mode=0o700, exist_ok=True)
    return path


def limit(db):
    row = db.execute("SELECT value FROM meta WHERE key='file_limit_mb'").fetchone()
    return int(row[0]) if row else 500


def enforce_limit(db, size):
    mb = limit(db)
    if size > mb * PART:
        raise HTTPException(413, f"单个文件不能超过 {mb} MB")


def lookup(db, file_id):
    row = db.execute("SELECT * FROM private_files WHERE id=?", (file_id,)).fetchone()
    if not row:
        raise HTTPException(404, "文件不存在，请刷新列表")
    return row


def scan_library(request, db, path):
    rows = db.execute(
        "SELECT id,name,size,parts,received,created FROM private_files ORDER BY rowid DESC"
    )
    uploads = {r["id"]: dict(r) for r in rows}
    files, index, errors = scan(path, uploads, PART)
    request.app.state.disk_files = index
    # 仅删除已确认从磁盘消失的上传记录。扫描异常时不清理，避免误丢续传进度。
    if not errors:
        for key in uploads.keys() - {f["id"] for f in files}:
            try:
                (path / key).lstat()
            except FileNotFoundError:
                db.execute("DELETE FROM private_files WHERE id=?", (key,))
            except OSError:
                errors += 1
    return files, errors


def external_file(request, db, file_id):
    root = directory(request)
    index = getattr(request.app.state, "disk_files", None)
    if index is None:
        scan_library(request, db, root)
        index = request.app.state.disk_files
    path, info = disk_file(root, index, file_id)
    if (
        path.parent == root
        and db.execute(
            "SELECT 1 FROM private_files WHERE id=?", (path.name,)
        ).fetchone()
    ):
        raise HTTPException(409, "文件正在由上传任务管理，请刷新列表")
    return path, info


@router.get("")
def inventory(request: Request, db: DB, admin: Admin):
    path = directory(request)
    files, errors = scan_library(request, db, path)
    return dict(
        directory=str(path),
        free=shutil.disk_usage(path).free,
        limit=limit(db),
        maxLimit=MAX_MB,
        chunkSize=PART,
        extensions=EXTENSIONS,
        files=files,
        scanErrors=errors,
    )


@router.put("/limit")
def set_limit(data: Limit, db: DB, admin: Admin):
    db.execute("INSERT OR REPLACE INTO meta VALUES('file_limit_mb',?)", (str(data.mb),))
    return {"limit": data.mb}


@router.post("", max_body_size=2 * PART)
def begin(data: Upload, request: Request, db: DB, admin: Admin):
    name = data.name
    if (
        re.search(r'[\\/:*?"<>|\x00-\x1f\x7f]', name)
        or not name.rpartition(".")[0].strip()
        or name.rpartition(".")[2].lower() not in EXTENSIONS
    ):
        raise HTTPException(422, "文件名或文件类型不支持，可先压缩为 ZIP")
    if len(data.hashes) != (data.size + PART - 1) // PART:
        raise HTTPException(422, "分片数量与文件大小不符")

    # 同名同大小的不同内容也必须隔离，避免续传时拼错文件。
    fingerprint = hashlib.sha256("".join(data.hashes).encode()).hexdigest()
    db.execute("BEGIN IMMEDIATE")
    enforce_limit(db, data.size)
    root = directory(request)
    row = db.execute(
        "SELECT id,size FROM private_files WHERE name=? AND fingerprint=?",
        (name, fingerprint),
    ).fetchone()
    if row:
        try:
            existing = (root / row["id"]).lstat()
        except FileNotFoundError:
            db.execute("DELETE FROM private_files WHERE id=?", (row["id"],))
            row = None
    if row:
        if (
            not regular(existing)
            or existing.st_size != row["size"]
            or row["size"] != data.size
        ):
            raise HTTPException(409, "文件大小异常，请移除旧记录后重传")
        saved = db.execute(
            "SELECT number FROM file_parts WHERE file_id=? AND saved=1", (row["id"],)
        )
        return {"id": row["id"], "saved": [r[0] for r in saved], "existing": True}

    if data.size + 64 * PART > shutil.disk_usage(root).free:
        raise HTTPException(507, "存储空间不足，请先清理文件")
    file_id = uuid.uuid4().hex
    db.execute(
        "INSERT INTO private_files(id,name,size,fingerprint,parts) VALUES(?,?,?,?,?)",
        (file_id, name, data.size, fingerprint, len(data.hashes)),
    )
    db.executemany(
        "INSERT INTO file_parts(file_id,number,digest) VALUES(?,?,?)",
        ((file_id, i, h) for i, h in enumerate(data.hashes)),
    )
    path = root / file_id
    try:
        with path.open("xb") as out:
            out.truncate(data.size)
    except OSError as exc:
        if not isinstance(exc, FileExistsError):
            path.unlink(missing_ok=True)
        raise HTTPException(507, "无法创建文件，请检查剩余空间及目录权限") from exc
    return {"id": file_id, "saved": [], "existing": False}


def store_part(db, root, file_id, number, body):
    row = lookup(db, file_id)
    part = db.execute(
        "SELECT digest,saved FROM file_parts WHERE file_id=? AND number=?",
        (file_id, number),
    ).fetchone()
    if not part or len(body) != min(PART, row["size"] - number * PART):
        raise HTTPException(422, "分片编号或长度不正确")
    if hashlib.sha256(body).hexdigest() != part["digest"]:
        raise HTTPException(422, "分片校验失败，请重新选择原文件")
    if part["saved"]:
        return {"ok": True}
    enforce_limit(db, row["size"])

    # 每个线程独立打开文件，写入互不重叠的区间。关文件后才提交进度。
    try:
        path = root / row["id"]
        info = path.lstat()
        if not regular(info) or info.st_size != row["size"]:
            raise HTTPException(409, "上传位置已变更")
        with path.open("r+b") as out:
            if not os.path.samestat(info, os.fstat(out.fileno())):
                raise HTTPException(409, "上传位置已变更")
            out.seek(number * PART)
            out.write(body)
    except OSError as exc:
        raise HTTPException(507, "分片写入失败，请检查空间或刷新文件列表") from exc
    changed = db.execute(
        "UPDATE file_parts SET saved=1 WHERE file_id=? AND number=? AND saved=0",
        (file_id, number),
    )
    if changed.rowcount:
        db.execute(
            "UPDATE private_files SET received=received+1 WHERE id=?", (file_id,)
        )
    else:
        lookup(db, file_id)
    return {"ok": True}


@router.put("/parts/{file_id}/{number}", max_body_size=PART)
async def upload_part(
    file_id: str, number: int, request: Request, db: DB, admin: Admin
):
    body = bytearray()
    try:
        async for block in request.stream():
            if len(body) + len(block) > PART:
                raise HTTPException(413, "分片超过 1 MB")
            body.extend(block)
    except ClientDisconnect:
        raise HTTPException(400, "分片传输已中断") from None
    return await run_in_threadpool(
        store_part, db, directory(request), file_id, number, body
    )


@router.get("/{file_id}/hashes")
def manifest(file_id: str, request: Request, db: DB, admin: Admin):
    if file_id.startswith("disk-"):
        path, info = external_file(request, db, file_id)
        # 普通扫描只读取元数据。选择并行下载后才按分片计算校验值。
        try:
            with path.open("rb") as src:
                if not os.path.samestat(info, os.fstat(src.fileno())):
                    raise HTTPException(409, "文件已变更")
                hashes = [
                    hashlib.sha256(block).hexdigest()
                    for block in iter(lambda: src.read(PART), b"")
                ]
        except OSError:
            raise HTTPException(403, "无法读取服务器文件，请检查权限") from None
        external_file(request, db, file_id)
        return hashes
    lookup(db, file_id)
    return [
        r[0]
        for r in db.execute(
            "SELECT digest FROM file_parts WHERE file_id=? ORDER BY number", (file_id,)
        )
    ]


@router.head("/{file_id}/download", include_in_schema=False)
@router.get("/{file_id}/download")
def download(file_id: str, request: Request, db: DB, admin: Admin):
    if file_id.startswith("disk-"):
        path, info = external_file(request, db, file_id)
        if not os.access(path, os.R_OK):
            raise HTTPException(403, "博客服务没有此文件的读取权限")
        name = path.name
    else:
        row = lookup(db, file_id)
        if row["received"] != row["parts"]:
            raise HTTPException(409, "文件尚未上传完成")
        path = directory(request) / row["id"]
        name = row["name"]
        try:
            info = path.lstat()
        except OSError:
            raise HTTPException(404, "存储文件缺失") from None
        if not regular(info) or info.st_size != row["size"]:
            raise HTTPException(404, "存储文件类型或大小异常")
    return CheckedDownload(
        path, filename=name, media_type="application/octet-stream", stat_result=info
    )


@router.delete("/{file_id}")
def remove(file_id: str, request: Request, db: DB, admin: Admin):
    if file_id.startswith("disk-"):
        path, info = external_file(request, db, file_id)
        try:
            unlink_disk_file(path, info)
        except OSError:
            raise HTTPException(
                409, "无法删除服务器文件，请检查目录权限或刷新列表"
            ) from None
        return {"ok": True}
    db.execute("BEGIN IMMEDIATE")
    row = lookup(db, file_id)
    db.execute("DELETE FROM private_files WHERE id=?", (file_id,))
    try:
        (directory(request) / row["id"]).unlink(missing_ok=True)
    except OSError as exc:
        raise HTTPException(409, "文件被占用或无法删除，请稍后再试") from exc
    return {"ok": True}
