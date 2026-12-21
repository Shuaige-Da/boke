# 用两次操作读懂 RainWave 的 FastAPI 后端

建议先打开 [本地页面](http://127.0.0.1:8731/) 和 [交互式接口文档](http://127.0.0.1:8731/docs)。二者使用同一个主机和端口，书房登录后可在同一浏览器的文档中试用管理接口。文档页若无法加载外部 Swagger 资源，可以直接查看 [OpenAPI 描述](http://127.0.0.1:8731/openapi.json)。在文档里执行写操作会改变真实本地数据，练习时可使用测试数据库。

## 第一遍，找出一个请求经过的文件

1. 从 [start.ps1](../start.ps1) 看 Uvicorn 的入口 `app.main:app`。工作目录已经切到 backend，因此 Python 从 app 包的 main.py 导入名为 app 的对象。
2. 在 [main.py](../backend/app/main.py) 中找 `create_app`。它把数据库路径交给 lifespan，启动时执行 initialize，之后通过 include_router 注册五组路由。测试也能创建一份应用，并传入临时数据库路径。
3. 打开 [posts.py](../backend/app/routers/posts.py) 的 `published_posts`。路由器前缀 `/api` 和装饰器路径 `/posts` 拼成 `GET /api/posts`。这个函数只需要数据库连接。管理端的 `all_posts` 额外声明了 Admin 依赖。
4. 打开 [database.py](../backend/app/database.py) 的 `get_db` 和 [auth.py](../backend/app/routers/auth.py) 的 `require_admin`。DB 和 Admin 都是 Annotated 类型别名。Depends 告诉 FastAPI 运行哪个函数，把它返回或 yield 的值传进路由。相同请求中的相同依赖默认会被复用。
5. 在 [api.js](../frontend/src/app/api.js) 的 `loadLibrary` 找到请求发起点。前端使用 fetch，后端返回 JSON。这里把文章对象映射为原阅读器使用的数组，并保留数据库 id 作为稳定标识。

## 第二遍，亲手保存一篇草稿

在书房里点「写文章」，填写标题和正文。打开浏览器开发者工具的网络面板，按 posts 过滤，再点「保存草稿」。可将以下请求体和面板里的实际值对照。

```json
{
  "title": "今天的湖",
  "body": "我在栈桥上看见了一条小鱼。",
  "category": 2,
  "published": false,
  "version": 1
}
```

在 [editor.js](../frontend/src/study/editor.js) 的 `savePost` 中，没有 id 时使用 POST，新建成功后把响应中的 id 和 version 写回编辑状态。再次点击发布时使用 PUT 和同一个 id。

阅读后端的核心签名。

```python
@router.post("/admin/posts", status_code=201, summary="新建草稿或发布文章")
def create_post(article: Article, db: DB, admin: Admin):
    ...
```

| 参数 | 来源 | 可观察的结果 |
| --- | --- | --- |
| article | Pydantic 从 JSON 解析 | 标题为空或分类无效时返回 422 |
| db | get_db 产生的连接 | 问号占位符把 SQL 和用户输入分开 |
| admin | require_admin 验证会话 | 未登录时返回 401，函数不会写入数据 |

`published` 省略时默认 False。发布前还会在 `Article.values` 检查正文。只查公开文章的 SQL 包含 `WHERE published=1`，所以另一个浏览器看不到草稿。点击发布后，前端会同时刷新访客列表和书房目录。

在两个标签页打开同一篇文章，先在一页保存，再在另一页保存。第二页拿到的是旧版本，`update_post` 的 `WHERE id=? AND version=?` 匹配不到记录，因此返回 409。这个条件让旧页面无法覆盖刚保存的内容。

## 第三遍，追踪一封回信

访客的 [post.js](../frontend/src/mail/post.js) 调用 `POST /api/mail`，对应 [visitors.py](../backend/app/routers/visitors.py) 的 `send_mail`。Postcard 继承 Message，只允许 text、name、pic。服务端填充日期。普通访客即使额外传了 reply，也会因为 extra="forbid" 收到 422。

管理员进入书房的「审核」并选择「留言」，发送回复时，`moderateEntry` 发出 `PATCH /api/admin/mail/{letter_id}`。路径里的编号交给 letter_id，正文交给 Correction，身份交给 Admin。再点隐藏时，同一接口会将 hidden 设为 true。SQL 里的 coalesce 会在缺少 reply 时保留旧回信。可以在 `test_mail` 看到这组断言。

## 两个权限按钮如何保存

在「文章」页顶部调整技术分享，会触发 [study.js](../frontend/src/study/study.js) 的 saveRule。它只提交一个范围、键名和新值。后端 [library.py](../backend/app/routers/library.py) 的 `PATCH /api/admin/site/rule` 读取最新配置并修改这一项，其他页面的授权保持原样。

在单篇文章旁调整权限，请看 [editor.js](../frontend/src/study/editor.js) 的 quickAccess，对应 [posts.py](../backend/app/routers/posts.py) 的 `PATCH /api/admin/posts/{post_id}/access`。请求体包含 access 和 version。与正文保存共用 snapshot 函数，遇到版本冲突返回 409。SQL 只更新权限和版本号，因此切换成公开也不会自动发布草稿。

实时预览由 [split.js](../frontend/src/study/split.js) 监听正文，停顿约 160 毫秒后发往 `POST /api/admin/preview`。该接口只生成预览，较早发出的请求即便较晚返回，也不会盖掉最新内容。自动保存仍走独立接口。

## 从上传接口追踪文件的可见性

打开 [library.py](../backend/app/routers/library.py)。上传接口的 kind 来自路径，folder 是查询参数，file 是表单内的 UploadFile。上传成功后先生成房主专用记录。列表中的标题、分组和公开状态在另一次 PUT 中保存，上传动作不会顺带发布照片。

[policy.py](../backend/app/policy.py) 的 enabled 负责父子栏目关系，allowed 继续检查分组和单项。readable 在此基础上检查文章发布与回收状态。可以把断点放在 public 和 media，分别打开缩略图和原图，观察 signed_in 的结果。切换到游客预览时，前台只请求公开版。测试用例 test_resource_and_restore 验证了分组隐藏后的直接文件请求。

打开 [house.py](../backend/app/routers/house.py) 查看备份恢复流程。还原会先保存本机当前状态，再按外键顺序替换业务表。备份不包含登录会话。

## 最后，理解事务什么时候结束

项目直接使用标准库 sqlite3。连接上下文在正常退出时提交，有异常时回滚。closing 结束后关闭连接。yield 将资源准备和回收分开，`scope="function"` 让收尾发生在响应发送之前。同步数据库调用放在普通 def 路由中，FastAPI 调度它们运行。主入口的异步中间件用 await 等待下游响应。

在 [test_routes.py](../backend/tests/test_routes.py) 中先看 client，再看 test_rollback。该用例只向测试实例注册一条故意抛出异常的路由。异常前它删除临时库里的文章，异常后重新查询时文章数量应保持不变。该路由不会出现在正常服务中。

从项目根目录运行以下命令，即可单步调试这些流程。

```powershell
Set-Location backend
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe -m pytest -k test_editor -vv
```

使用 PyCharm 时，选择 backend/.venv/Scripts/python.exe 作为解释器，工作目录设为 backend。建议在 `get_db` 的 yield、`require_admin`、`create_post` 的 execute 和 `update_mail` 的 fetchone 处打断点。调试时观察字段和版本号，避免截图或打印口令、会话 Cookie。
