"""全站统一的开放规则。所有访客查询都先经过这一层。"""

import json
from fastapi import HTTPException

DEFAULTS = dict.fromkeys(
    "articles tech loft album work links mail writeMail comments writeComments about music skip playlist season time wind effects background fullscreen search archive assistant examples shareArticle postcard".split(),
    "public",
)
DEFAULTS.update(life="owner", download="owner", docs="owner", novel="off")
CATEGORY = {
    1: "tech",
    2: "life",
    3: "life",
    4: "novel",
    6: "work",
    7: "album",
    8: "study",
    9: "articles",
}
DEFAULT_CONFIG = {
    "features": DEFAULTS,
    "groups": {},
    "email": "3347556734@qq.com",
    "intro": "我想把喜欢的东西都留在这里。一段好用的程序，一次没有目的地的散步，还有风吹过草坡的那几秒。",
    "github": "",
    "welcome": "",
    "volume": 35,
    "mode": "顺序",
    "clock": "24",
    "theme": "auto",
    "background": "window",
    "autoplay": False,
}


def config(db):
    row = db.execute("SELECT value FROM meta WHERE key='config'").fetchone()
    raw = json.loads(row[0]) if row else {}
    # 旧备份中可能包含已下线的资源。仅保留当前支持的功能及其分组。
    features = {k: raw.get("features", {}).get(k, v) for k, v in DEFAULTS.items()}
    groups = {
        k: v
        for k, v in raw.get("groups", {}).items()
        if k.partition(":")[0] in DEFAULTS and not k.startswith("background:")
    }
    return {**DEFAULT_CONFIG, **raw, "features": features, "groups": groups}


def enabled(cfg, key):
    """从子功能向上检查。例如允许投递留言，也必须开放留言栏目。"""
    if key in ("novel", "study"):
        return False
    if key == "life" and not enabled(cfg, "articles"):
        return False
    parents = {
        "writeMail": "mail",
        "writeComments": "comments",
        "download": "album",
        "life": "loft",
        "album": "loft",
        "playlist": "music",
        "skip": "music",
        "examples": "work",
        "tech": "articles",
        "archive": "articles",
        "comments": "articles",
        "search": "articles",
        "postcard": "mail",
        "shareArticle": "articles",
    }
    return cfg["features"].get(key) == "public" and (
        key not in parents or enabled(cfg, parents[key])
    )


def require(cfg, key):
    if not enabled(cfg, key):
        raise HTTPException(403, "该功能暂未开放")


def access_record(row):
    """旧内容和历史快照的继承权限原本就受上级限制，读取时归一化，不改原始备份。"""
    data = dict(row)
    if data.get("access") == "inherit":
        data["access"] = "public"
    return data


def allowed(cfg, kind, group, visibility):
    # 私人目录优先于条目的“公开”，避免从其他入口读到被上级关闭的内容。
    return (
        enabled(cfg, kind)
        and cfg["groups"].get(kind + ":" + group, "public") == "public"
        and visibility in ("inherit", "public")
    )


def readable(cfg, p):
    """先检查发布状态，再检查文章所属栏目、分组和单篇权限。"""
    return (
        p
        and p["published"]
        and not p["deleted"]
        and enabled(cfg, "articles")
        and allowed(cfg, CATEGORY[p["category"]], p["folder"], p["access"])
    )


def visible_post(db, post_id):
    p = db.execute("SELECT * FROM posts WHERE id=?", (post_id,)).fetchone()
    if not readable(config(db), p):
        raise HTTPException(404, "文章未公开")
    return p


def migrate(db):
    # 只补缺失字段。旧版手账从发布列表移入私人区域，既有文章 ID 保持不变。
    for table, fields in {
        "posts": {
            "folder": "TEXT DEFAULT ''",
            "access": "TEXT DEFAULT 'public'",
            "deleted": "INTEGER DEFAULT 0",
            "summary": "TEXT DEFAULT ''",
            "tags": "TEXT DEFAULT ''",
            "slug": "TEXT DEFAULT ''",
            "cover": "INTEGER DEFAULT 0",
            "position": "INTEGER DEFAULT 0",
        },
        "mail": {"approved": "INTEGER DEFAULT 0"},
        "comments": {"approved": "INTEGER DEFAULT 0"},
    }.items():
        names = {r["name"] for r in db.execute("PRAGMA table_info(" + table + ")")}
        for field, definition in fields.items():
            if field not in names:
                db.execute(f"ALTER TABLE {table} ADD COLUMN {field} {definition}")
    if db.execute("INSERT OR IGNORE INTO meta VALUES('owner_v1','1')").rowcount:
        db.execute("UPDATE posts SET category=2,access='owner' WHERE category IN (2,3)")
        db.execute("UPDATE posts SET access='owner' WHERE category=4")
