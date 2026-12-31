"""Assemble Vue DOM templates and ordered script tags. Files stay separate for debugging."""

import hashlib
import json
import sys
from pathlib import Path

BASE = Path(__file__).resolve().parent
SRC = BASE / "src"


def read(name):
    return (SRC / name).read_text("utf-8-sig")


components = {
    "ADMIN": "study/admin",
    "ASSISTANT": "app/assistant",
    "WRITING": "study/writing",
    "SPLIT": "study/split",
    "RULES": "study/rules",
    "MEDIA": "study/media",
    "FILES": "study/files",
    "SETTINGS": "study/settings",
    "INBOX": "study/inbox",
    "LOFT": "loft/loft",
    "STATIONS": "loft/stations",
    "READ": "reader/reader",
    "POST": "mail/post",
}
styles = [
    "app/ui",
    "scene/interaction",
    "reader/reader",
    "loft/loft",
    "mail/post",
    "scene/season",
    "study/study",
    "study/dashboard",
    "study/workspace",
    "study/permissions",
    "study/files",
    "app/assistant",
]
scripts = [
    "app/icons",
    "scene/sky",
    "scene/outfits",
    "scene/actors",
    "scene/window",
    "scene/seasons",
    "scene/world",
    "scene/controls",
    "library/chapters",
    "library/collection",
    "app/api",
    "app/portal",
    "app/assistant",
    "reader/reader",
    "loft/studio",
    "loft/loft",
    "mail/post",
    "mail/poster",
    "study/split",
    "study/editor",
    "study/media",
    "app/choices",
    "study/permissions",
    "study/files",
    "study/study",
    "app/ui",
]
html = read("app/ui.html")
for key, path in components.items():
    html = html.replace("<!--" + key + "-->", read(path + ".html"))
art = BASE / "public/assets"
assets = {}
for image in sorted(art.rglob("*.webp")):
    if image.stem in assets:
        raise ValueError(f"Duplicate asset key: {image.stem}")
    assets[image.stem] = "/assets/" + image.relative_to(art).as_posix()
tags = [
    '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">',
    '<title>RainWave · 四季湖畔</title><link rel="icon" href="/assets/actors/cat.webp">',
]
def urls(names, ext):
    # 开发模式保留单文件调试。发布时按清单顺序合并，内容变化自动换 URL。
    if "--release" not in sys.argv:
        return [f"/src/{name}.{ext}" for name in names]
    separator = ";\n" if ext == "js" else "\n"
    body = separator.join(read(f"{name}.{ext}") for name in names).encode()
    digest = hashlib.sha256(body).hexdigest()[:16]
    dest = BASE / "public/assets/build" / f"app.{digest}.{ext}"
    dest.parent.mkdir(exist_ok=True)
    dest.write_bytes(body)
    return [f"/assets/build/{dest.name}"]


for url in urls(styles + ["app/portal"], "css"):
    tags.append(f'<link rel="stylesheet" href="{url}">')
tags += [
    '</head><body><div id="world" aria-hidden="true"></div>',
    read("study/fields.html"),
    html,
    "<script>const assets=" + json.dumps(assets)
    + ", fileWorkerURL=" + json.dumps(urls(["study/file-worker"], "js")[0]) + "</script>",
    '<script src="/vendor/pixi.js"></script>',
    '<script src="/vendor/vue.js"></script>',
]
for url in urls(scripts, "js"):
    tags.append(f'<script src="{url}"></script>')
tags.append("</body></html>")
(BASE / "index.html").write_text("\n".join(tags), "utf-8")
