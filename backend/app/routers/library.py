"""管理媒体和书签。公开列表与文件下载使用同一条权限判断。"""

import json, subprocess, uuid, shutil
from pathlib import Path
from typing import Literal
from fastapi import APIRouter, Request, HTTPException, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, ConfigDict, Field, HttpUrl, TypeAdapter
from PIL import Image, ImageOps
from markdown_it import MarkdownIt
from markdownify import markdownify
from ..database import DB
from ..inference import ready
from ..policy import access_record, config, enabled, allowed, DEFAULTS, require
from .auth import Admin, signed_in

router = APIRouter(prefix="/api", tags=["资源库与权限"])
Access = Literal["owner", "public"]


class Site(BaseModel):
    """站点配置的完整请求体。Literal 限制前端下拉框以外的非法取值。"""

    features: dict[str, Literal["public", "owner", "off"]]
    groups: dict[str, Literal["public", "owner", "off"]]
    email: str = Field(max_length=125)
    intro: str = Field(max_length=800)
    github: str = ""
    welcome: str = Field(default="", max_length=100)
    volume: int = Field(ge=0, le=100)
    mode: Literal["顺序", "随机", "单曲"]
    clock: Literal["24", "12", "日期"]
    theme: Literal["auto", "spring", "summer", "autumn", "winter"]
    background: Literal["window", "meadow"]
    autoplay: bool = False


class Item(BaseModel):
    """文件和链接共用这些可编辑字段，实际文件名和类型由上传接口生成。"""

    kind: Literal["links", "work", "album", "music", "study"]
    title: str = Field(min_length=1, max_length=140)
    folder: str = Field(default="", max_length=90)
    access: Access = "owner"
    description: str = Field(default="", max_length=1600)
    url: str = ""
    demo: str = ""
    stack: str = ""
    position: int = 0
    active: bool = False
    season: str = ""
    period: str = ""
    cover: int = 0


def checkurl(url):
    if url:
        try:
            TypeAdapter(HttpUrl).validate_python(url)
        except ValueError:
            raise HTTPException(422, "请填写完整的 http 或 https 链接")


@router.get("/admin/site")
def settings(db: DB, admin: Admin):
    return config(db)


class Rule(BaseModel):
    scope: Literal["features", "groups"]
    key: str = Field(max_length=128)
    value: Literal["public", "owner", "off"]


@router.patch("/admin/site/rule", summary="只保存当前更改的栏目或分组权限")
def update_rule(rule: Rule, db: DB, admin: Admin):
    if rule.scope == "features":
        valid = rule.key in DEFAULTS and rule.key != "novel"
    else:
        kind, _, folder = rule.key.partition(":")
        valid = bool(folder) and kind in (
            "tech",
            "life",
            "articles",
            "album",
            "music",
            "links",
            "work",
        )
    if not valid:
        raise HTTPException(422, "未知的栏目或分组")
    # 先获取写锁再读取配置，防止另一窗口的其他权限修改被旧页面覆盖。
    db.execute("BEGIN IMMEDIATE")
    data = config(db)
    data[rule.scope][rule.key] = rule.value
    db.execute(
        "INSERT OR REPLACE INTO meta VALUES('config',?)",
        (json.dumps(data, ensure_ascii=False),),
    )
    return data


@router.put("/admin/site")
def save_settings(site: Site, db: DB, admin: Admin):
    checkurl(site.github)
    data = site.model_dump()
    data["features"] = {k: v for k, v in data["features"].items() if k in DEFAULTS}
    data["features"]["novel"] = "off"
    db.execute(
        "INSERT OR REPLACE INTO meta VALUES('config',?)",
        (json.dumps(data, ensure_ascii=False),),
    )
    return data


def unpack(row):
    data = access_record(row)
    data.update(json.loads(data.pop("metadata")))
    data.pop("file")
    return data


def public(cfg, row):
    # 列表、缩略图、播放器、下载都复用本函数。仅在前端隐藏按钮无法保护文件。
    if not row or row["deleted"] or row["kind"] not in ("music", "album", "work", "links"):
        return False
    if row["kind"] == "music" and not json.loads(row["metadata"]).get("active"):
        return False
    return allowed(cfg, row["kind"], row["folder"], row["access"])


@router.get("/site")
def visitor_site(db: DB, request: Request):
    cfg = config(db)
    flags = {key: enabled(cfg, key) for key in DEFAULTS}
    # 不向浏览器下发私人目录的名字或被关闭的联系方式。
    data = {
        key: cfg[key]
        for key in ("welcome", "clock", "theme", "background", "autoplay", "mode", "volume")
    }
    if flags["about"]:
        data.update({k: cfg[k] for k in ("email", "intro", "github")})
    data["features"] = flags
    if flags["assistant"]:
        data["assistantMode"] = "local" if ready(request) else "search"
    data["resources"] = [
        unpack(r)
        for r in db.execute("SELECT * FROM resources WHERE deleted=0")
        if public(cfg, r)
    ]
    return data


@router.get("/admin/resources")
def inventory(db: DB, admin: Admin):
    return [
        unpack(r)
        for r in db.execute(
            "SELECT * FROM resources WHERE kind IN ('study','music','album','links','work') ORDER BY id DESC"
        )
    ]


def store(db, item, file="", mime="", id=0):
    checkurl(item.url)
    checkurl(item.demo)
    if item.kind == "study":
        item.access = "owner"
    if id and item.kind == "study":
        # 扩展名根据实际上传文件确定。编辑标题时不能改下载类型。
        previous = db.execute(
            "SELECT metadata FROM resources WHERE id=? AND kind='study'", (id,)
        ).fetchone()
        if previous:
            item.stack = json.loads(previous[0])["stack"]
    if item.kind == "links" and not item.url:
        raise HTTPException(422, "缺少网址")
    meta = item.model_dump(exclude={"kind", "folder", "access", "title"})
    values = (item.title, item.folder, item.access, json.dumps(meta, ensure_ascii=False))
    if id:
        changed = db.execute(
            "UPDATE resources SET title=?,folder=?,access=?,metadata=? WHERE id=? AND kind=?",
            (*values, id, item.kind),
        )
        if not changed.rowcount:
            raise HTTPException(404, "资源不存在")
    else:
        id = db.execute(
            "INSERT INTO resources(title,folder,access,metadata,kind,file,mime) VALUES(?,?,?,?,?,?,?)",
            (*values, item.kind, file, mime),
        ).lastrowid
    return {"id": id}


@router.post("/admin/resources")
def add(item: Item, db: DB, admin: Admin):
    if item.kind not in ("links", "work"):
        raise HTTPException(422, "需要文件")
    return store(db, item)


@router.put("/admin/resources/{id}")
def change(id: int, item: Item, db: DB, admin: Admin):
    return store(db, item, id=id)


class ResourceAccess(BaseModel):
    model_config = ConfigDict(extra="forbid")
    access: Access


@router.patch("/admin/resources/{id}/access", summary="在资源列表修改单项权限")
def change_access(id: int, change: ResourceAccess, db: DB, admin: Admin):
    # 只改权限，避免列表中的旧数据覆盖其他窗口刚编辑的标题、分组或播放设置。
    # 用白名单保护学习资料和回收站，公开时仍由 public() 校验栏目、分组与播放列表。
    row = db.execute(
        "UPDATE resources SET access=? WHERE id=? AND deleted=0 "
        "AND kind IN ('album','music','links','work') RETURNING access",
        (change.access, id),
    ).fetchone()
    if row is None:
        raise HTTPException(404, "该资源不存在或不允许调整权限")
    return dict(row)


@router.put("/admin/resources/{id}/trash")
def trash(id: int, deleted: bool, db: DB, admin: Admin):
    db.execute("UPDATE resources SET deleted=?,access='owner' WHERE id=?", (deleted, id))
    return {"deleted": deleted}


def directory(request):
    path = request.app.state.database.parent / "media"
    path.mkdir(exist_ok=True)
    return path


def photo(data, path):
    # 解码后重新写出展示版本，移除 GPS 等 EXIF 信息，不公开原文件。
    with Image.open(data) as raw:
        if raw.width * raw.height > 40000000:
            raise ValueError()
        # JPEG 在解码时就可以降采样，先缩略再旋转，避免多份全尺寸像素同时驻留。
        raw.draft("RGB", (3000, 3000))
        raw.thumbnail((3000, 3000))
        ImageOps.exif_transpose(raw, in_place=True)
        img = raw if raw.mode == "RGB" else raw.convert("RGB")
        img.save(str(path) + ".webp", "WEBP", quality=91)
        img.thumbnail((620, 620))
        img.save(str(path) + ".thumb", "WEBP", quality=84)
        return Image.MIME[raw.format]


@router.post("/admin/upload/{kind}")
def upload(
    kind: str, file: UploadFile, request: Request, db: DB, admin: Admin, folder: str = ""
):
    if kind not in ("music", "album", "study") or not file.filename:
        raise HTTPException(422, "请选择资源")
    if file.size and file.size > 256 * 1024**2:
        raise HTTPException(413, "单个文件上限 256 MB")
    name = Path(file.filename)
    item = Item(kind=kind, title=name.stem[:140], folder=folder)
    path = directory(request) / uuid.uuid4().hex
    try:
        with path.open("wb") as f:
            shutil.copyfileobj(file.file, f)
        if kind == "study":
            if name.suffix.lower() not in (
                ".pdf",
                ".md",
                ".txt",
                ".docx",
                ".pptx",
                ".html",
                ".xlsx",
            ):
                raise ValueError()
            mime = "application/octet-stream"
            if name.suffix.lower() == ".pdf":
                with path.open("rb") as f:
                    if f.read(5) != b"%PDF-":
                        raise ValueError()
                mime = "application/pdf"
            item.stack = name.suffix.lower()
        elif kind == "album":
            mime = photo(path, path)
        else:
            # 只允许本地媒体容器，禁止探测器读取外部播放列表。
            with path.open("rb") as f:
                head = f.read(16)
            if not (
                head.startswith((b"ID3", b"OggS", b"RIFF", b"fLaC", b"\x1aE\xdf\xa3", b"\xff"))
                or head[4:8] == b"ftyp"
            ):
                raise ValueError()
            probe = subprocess.check_output(
                [
                    "ffprobe",
                    "-v",
                    "error",
                    "-protocol_whitelist",
                    "file",
                    "-show_entries",
                    "stream=codec_type",
                    "-of",
                    "json",
                    str(path),
                ],
                timeout=12,
            )
            if not any(
                stream.get("codec_type") == "audio" for stream in json.loads(probe)["streams"]
            ):
                raise ValueError()
            mime = {
                "mp3": "audio/mpeg",
                "m4a": "audio/mp4",
                "flac": "audio/flac",
                "ogg": "audio/ogg",
                "wav": "audio/wav",
            }[name.suffix[1:].lower()]
        return store(db, item, path.name, mime)
    except Exception:
        for suffix in ("", ".webp", ".thumb"):
            Path(str(path) + suffix).unlink(missing_ok=True)
        raise HTTPException(422, "无法读取此格式，请检查文件内容或大小") from None


@router.get("/admin/study/{id}/read", summary="只在书房内预览学习资料")
def read_document(id: int, request: Request, db: DB, admin: Admin):
    # 网页文档先转成 Markdown，避免将上传的脚本带进管理界面。
    row = db.execute(
        "SELECT * FROM resources WHERE kind='study' AND id=? AND deleted=0", (id,)
    ).fetchone()
    if not row:
        raise HTTPException(404, "资料不存在")
    path = directory(request) / row["file"]
    fmt = json.loads(row["metadata"])["stack"]
    if path.stat().st_size > 3000000 or fmt not in (".txt", ".md", ".html"):
        raise HTTPException(422, "请下载原件阅读")
    try:
        body = path.read_text("utf-8-sig")
    except UnicodeDecodeError:
        raise HTTPException(422, "请下载原件阅读")
    if fmt == ".html":
        body = markdownify(body, heading_style="ATX")
    return {"html": markdown(body)}


@router.get("/files/{id}")
def media(
    id: int,
    request: Request,
    db: DB,
    private: bool = False,
    thumb: bool = False,
    download: bool = False,
):
    # FastAPI 把路径段绑定给 id，把 private、thumb 等查询参数转成布尔值。
    # private 只表示希望使用管理视图，实际身份仍要靠服务端会话验证。
    row = db.execute("SELECT * FROM resources WHERE id=?", (id,)).fetchone()
    cfg = config(db)
    owner = private and signed_in(request, db)
    if (
        not row
        or row["kind"] not in ("study", "music", "album")
        or not row["file"]
        or row["deleted"]
        or (not owner and not public(cfg, row))
    ):
        raise HTTPException(404, "未找到文件")
    path = directory(request) / row["file"]
    mime = row["mime"]
    filename = None
    if row["kind"] == "study":
        if download or mime != "application/pdf":
            filename = row["title"] + json.loads(row["metadata"])["stack"]
    elif mime.startswith("image/"):
        if download and not owner:
            require(cfg, "download")
        if not (owner and download):
            path = Path(str(path) + (".thumb" if thumb else ".webp"))
            mime = "image/webp"
        if download:
            filename = row["title"] + (
                ".webp" if mime == "image/webp" else "." + mime.split("/")[-1]
            )
    return FileResponse(path, media_type=mime, filename=filename)


@router.post("/admin/import")
def convert(file: UploadFile, admin: Admin):
    if not file.filename or (file.size or 0) > 3000000:
        raise HTTPException(422, "请选择 3 MB 以内的文档")
    name = Path(file.filename)
    if name.suffix.lower() not in (".md", ".markdown", ".html", ".htm", ".txt"):
        raise HTTPException(422, "支持 Markdown、文本和 HTML")
    try:
        text = file.file.read().decode("utf-8-sig")
    except UnicodeDecodeError:
        raise HTTPException(422, "请使用 UTF-8 编码")
    return {
        "title": name.stem,
        "body": (
            markdownify(text, heading_style="ATX")
            if name.suffix.lower() in (".html", ".htm")
            else text
        ),
    }


def markdown(text):
    return (
        MarkdownIt("commonmark", {"html": False, "breaks": True}).enable("table").render(text)
    )


@router.post("/admin/preview")
def preview(data: dict, admin: Admin):
    return {"html": markdown(str(data.get("body", ""))[:500000])}
