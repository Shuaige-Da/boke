"""单管理员的本地书房。浏览器只持有随机会话，密码交给 Argon2 库验证。"""

import os, pyotp
import secrets
import time
from collections import deque
from threading import Lock
from typing import Annotated

from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, SecretStr

from ..database import DB

router = APIRouter(prefix="/api/auth", tags=["书房登录"])
hasher = PasswordHasher()
cookie = "rw_session"
lifetime = 8 * 3600
attempts = deque()
lock = Lock()


class Credentials(BaseModel):
    # SecretStr 可以避免在打印模型时直接显示密码。
    password: SecretStr
    code: str = ""


def signed_in(request: Request, db: DB) -> bool:
    token = request.cookies.get(cookie, "")
    return (
        db.execute(
            "SELECT 1 FROM sessions WHERE token=? AND expires>?", (token, int(time.time()))
        ).fetchone()
        is not None
    )


def require_admin(request: Request, db: DB) -> bool:
    # 每个受保护的接口都在服务端验证。前端隐藏按钮只为改善交互。
    if not signed_in(request, db):
        raise HTTPException(401, "请先登录书房")
    return True


Admin = Annotated[bool, Depends(require_admin, scope="function")]


@router.get("/me", summary="查看是否已经初始化和登录")
def status(request: Request, db: DB):
    configured = db.execute("SELECT 1 FROM meta WHERE key='password'").fetchone()
    return {
        "totp": bool(os.getenv("RAINWAVE_TOTP")),
        "configured": bool(configured),
        "authenticated": signed_in(request, db),
    }


@router.post("/login", summary="本机首次设置密码，之后验证密码并创建会话")
def login(data: Credentials, request: Request, response: Response, db: DB):
    password = data.password.get_secret_value()
    if not 10 <= len(password) <= 128:
        raise HTTPException(422, "密码长度应为 10 至 128 个字符")
    # 这是单进程本地服务，限制一分钟内的尝试次数。
    now = time.monotonic()
    with lock:
        while attempts and attempts[0] < now - 60:
            attempts.popleft()
        if len(attempts) >= 8:
            raise HTTPException(429, "尝试过多，请稍后再试")
        attempts.append(now)
    secret = os.getenv("RAINWAVE_TOTP")
    if secret and not pyotp.TOTP(secret).verify(data.code):
        raise HTTPException(401, "动态验证码不正确")
    row = db.execute("SELECT value FROM meta WHERE key='password'").fetchone()
    if row is None:
        # 只允许直接来自本机的首次设置。唯一键避免两个请求同时设置成功。
        if (
            os.getenv("RAINWAVE_PRODUCTION") == "1"
            or not request.client
            or request.client.host not in ("127.0.0.1", "::1")
        ):
            raise HTTPException(403, "首次设置仅限本机")
        changed = db.execute(
            "INSERT OR IGNORE INTO meta VALUES('password',?)", (hasher.hash(password),)
        )
        if not changed.rowcount:
            raise HTTPException(409, "已完成初始化，请重新登录")
    else:
        try:
            hasher.verify(row["value"], password)
        except VerifyMismatchError:
            raise HTTPException(401, "密码不正确") from None

    token = secrets.token_urlsafe(32)
    db.execute(
        "DELETE FROM sessions WHERE expires<=? OR token=?",
        (int(time.time()), request.cookies.get(cookie, "")),
    )
    db.execute("INSERT INTO sessions VALUES(?,?)", (token, int(time.time()) + lifetime))
    # 清掉旧版仅限 /api 的同名 Cookie，登录后才能在 /docs 复用会话。
    response.delete_cookie(cookie, path="/api")
    response.set_cookie(
        cookie,
        token,
        max_age=lifetime,
        httponly=True,
        samesite="strict",
        secure=request.url.scheme == "https",
        path="/",
    )
    return {"authenticated": True, "configured": True}


@router.post("/logout", summary="撤销当前会话")
def logout(request: Request, response: Response, db: DB):
    db.execute("DELETE FROM sessions WHERE token=?", (request.cookies.get(cookie, ""),))
    response.delete_cookie(cookie, path="/api")
    response.delete_cookie(cookie, path="/")
    return {"authenticated": False}
