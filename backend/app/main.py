"""应用入口。通过工厂创建 app，测试可传入自己的临时数据库。"""

import os
from contextlib import asynccontextmanager, closing
from pathlib import Path
from urllib.parse import urlsplit

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from starlette.middleware.trustedhost import TrustedHostMiddleware

from .database import DEFAULT_DB, initialize, connect
from .routers import auth, posts, visitors, library, house, assistant, files
from .policy import config, enabled

FRONTEND = Path(__file__).resolve().parents[2] / "frontend"


def create_app(database: Path = DEFAULT_DB) -> FastAPI:
    @asynccontextmanager
    async def lifespan(app: FastAPI):
        # 启动时建表一次。请求期间通过 request.app.state 找回当前数据库路径。
        app.state.database = database
        initialize(database)
        # 公网服务不得通过首次访问抢先设置密码。缺少已初始化的书房时拒绝启动。
        if os.getenv("RAINWAVE_PRODUCTION") == "1":
            with closing(connect(database)) as db:
                if not db.execute("SELECT 1 FROM meta WHERE key='password'").fetchone():
                    raise RuntimeError("请先在本地初始化房主账号再启动生产服务")
        yield

    app = FastAPI(title="RainWave 湖畔博客", version="1.0", lifespan=lifespan)
    hosts = ["127.0.0.1", "localhost"]
    if os.getenv("RAINWAVE_PRODUCTION") == "1":
        hosts.extend(["rainwave.top", "www.rainwave.top"])
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=hosts)

    @app.middleware("http")
    async def same_origin(request: Request, call_next):
        # 本机前后端同源，浏览器跨站提交时拒绝写操作。
        if request.method not in ("GET", "HEAD", "OPTIONS"):
            origin = request.headers.get("origin")
            if (origin and urlsplit(origin).netloc != request.headers["host"]) or (
                request.headers.get("sec-fetch-site") == "cross-site"
            ):
                return JSONResponse({"detail": "请通过本站提交"}, status_code=403)
        path = request.url.path
        if path in ("/docs", "/openapi.json", "/redoc", "/docs/oauth2-redirect"):
            with closing(connect(database)) as db:
                cfg = config(db)
                if not enabled(cfg, "docs") and (
                    cfg["features"].get("docs") == "off" or not auth.signed_in(request, db)
                ):
                    return JSONResponse({"detail": "仅房主可用"}, 403)
        response = await call_next(request)
        if (
            request.method != "GET"
            and (path.startswith("/api/auth/") or path.startswith("/api/admin/"))
            and not any(k in path for k in ("autosaves", "preview"))
            and not path.startswith("/api/admin/files/parts/")
        ):
            with closing(connect(database)) as db, db:
                db.execute(
                    "INSERT INTO events(action) VALUES(?)",
                    (f"{request.method} {path} · {response.status_code}",),
                )

        if request.url.path.startswith("/api/"):
            response.headers["Cache-Control"] = "no-store"
        response.headers["X-Content-Type-Options"] = "nosniff"
        return response

    @app.exception_handler(RequestValidationError)
    async def invalid_input(request: Request, exc: RequestValidationError):
        # 只返回错误字段，不回显可能含密码的请求体。
        errors = [{"field": e["loc"], "reason": e["msg"]} for e in exc.errors()]
        return JSONResponse({"detail": "输入格式或长度不符合要求", "errors": errors}, 422)

    # include_router 把子模块中的路由注册到同一个应用及 /docs。
    for module in (auth, posts, visitors, library, house, assistant, files):
        app.include_router(module.router)

    @app.get("/", include_in_schema=False)
    def homepage():
        return FileResponse(FRONTEND / "index.html", headers={"Cache-Control": "no-cache"})

    # 只公开前端资源。数据库、源码示例数据和虚拟环境均在静态目录以外。
    for name, folder in [
        ("src", "src"),
        ("vendor", "public/vendor"),
        ("assets", "public/assets"),
    ]:
        app.mount("/" + name, StaticFiles(directory=FRONTEND / folder), name=name)
    return app


app = create_app()
