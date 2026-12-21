"""SQLite 生命周期。一个请求借用一个连接，不在请求间共享游标。"""

import json
import os
import sqlite3
from contextlib import closing
from pathlib import Path
from typing import Annotated, Iterator

from .policy import migrate
from fastapi import Depends, Request

HERE = Path(__file__).parent
DEFAULT_DB = Path(os.getenv("RAINWAVE_DATA", HERE.parent / "data")) / "rainwave.sqlite3"


def connect(path: Path) -> sqlite3.Connection:
    # 同步依赖和路由可能由 FastAPI 的不同工作线程调用。
    # 允许线程交接，但每个请求独占连接，避免同时操作同一事务。
    db = sqlite3.connect(path, timeout=5, check_same_thread=False)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys=ON")
    return db


def initialize(path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with closing(connect(path)) as db, db:
        db.execute("PRAGMA journal_mode=WAL")
        db.executescript((HERE / "schema.sql").read_text("utf-8-sig"))
        # 独立标记首次导入。即使以后删光示例，重启也不会把它们重新插入。
        imported = db.execute("INSERT OR IGNORE INTO meta VALUES('seed','1')")
        if imported.rowcount:
            rows = json.loads((HERE / "sample.json").read_text("utf-8"))
            db.executemany(
                "INSERT INTO posts(title,category,day,body,published) VALUES(?,?,?,?,1)", rows
            )

        migrate(db)


def get_db(request: Request) -> Iterator[sqlite3.Connection]:
    # yield 前建立连接，yield 后由上下文管理器收尾。
    # with db 正常退出提交，抛出异常则回滚。closing 再负责真正关闭连接。
    with closing(connect(request.app.state.database)) as db, db:
        yield db


# function 作用域使事务在返回 HTTP 响应前结束，提交失败时客户端不会先看到成功。
DB = Annotated[sqlite3.Connection, Depends(get_db, scope="function")]
