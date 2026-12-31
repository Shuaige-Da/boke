# RainWave · 四季湖畔

[RainWave](https://rainwave.top/) 是一个四季像素风个人博客。前端保留 Vue 3、PixiJS 和 Canvas 场景，后端使用 FastAPI、Pydantic 和 SQLite。由一个服务提供网页和接口，浏览器无需跨域配置。

## 运行与审核

Windows PowerShell 进入项目根目录后运行以下命令。

```powershell
git clone https://github.com/Shuaige-Da/boke.git
Set-Location boke
.\start.ps1
```

打开 [本地首页](http://127.0.0.1:8731/)。如果服务已在运行，直接打开链接即可。结束前台进程可按 Ctrl+C。服务只监听本机。复制到另一台 Windows 电脑时不携带虚拟环境，准备 Python 3.12，启动脚本会在缺少环境时安装锁定依赖。

- 欢迎页右上角选择四季。自动模式按浏览器本地月份，3–5 月为春，6–8 月为夏，9–11 月为秋，12–2 月为冬。设置里还可预览日出、正午、日落和月夜。
- [进入首页](http://127.0.0.1:8731/#home) 后可从顶部进入文章、网站、项目、留言、关于和房主。左侧另有技术分享、阁楼和润万物小助手。小助手可对话、查找公开文章和说明站内操作。
- 通过欢迎页小屋或顶栏「房主」进入 [私人书房](http://127.0.0.1:8731/#admin)。首次在本机设置至少 10 个字符的密码，已初始化的书房沿用原密码。返回首页会保留会话，在共享电脑上请点击「退出登录」。
- 书房左侧管理内容，右侧是游客预览、AI 助手、站点设置、回收站、备份恢复和操作记录。点击中间面板右上角的关闭按钮可收起工作区。手机上工具放在上方，内容导航位于底部。
- 各栏目的权限位于对应列表顶部，修改后自动保存。分组存在时可展开「分组权限」。全站通用开关位于「站点设置」。文章、相册、音乐、网站分享和项目共用权限胶囊，点击可以选「公开」或「仅房主」。上级栏目或分组受限时，内容显示为带锁的「仅房主」，重新开放后恢复原有单项设置。草稿仍需另行发布。
- 书房的「游客预览」打开独立标签页，展示公开内容并隐藏管理入口。再次点击同一位置的眼睛按钮即可回到原编辑窗口，也保留了「返回书房」。预览与当前浏览器共享登录会话，提交留言会真实写入数据库。测试匿名访问可使用无痕窗口。
- 「写文章」支持 Markdown、摘要、封面、标签、文章别名和排序。可导入 UTF-8 编码的 Markdown、TXT 和 HTML，最大 3 MB。旧样文保留原有插图和代码语法。编辑停止约 0.75 秒后自动保存，可在列表恢复。手动保存旧文章会产生历史版本。载入旧版后需要再次保存才会生效。
- 文章、生活记录和学习笔记默认同时显示编辑与实时预览。拖动中间分界线调整比例，双击平分，键盘聚焦后用方向键调整。点击任一栏右上角的放大图标可铺满中间工作区，再点一次恢复，Esc 也能恢复双栏。窄屏自动切换为上下排布。
- 「记生活」新建仅房主可见的记录。旧随笔已合并到生活记录。小说保留原始数据，入口已停用。
- 「学习资料」按课程名分组，用排序数字安排章节。可编写笔记，上传 PDF、Markdown、HTML、TXT、DOCX、PPTX、XLSX。PDF 使用浏览器阅读器，3 MB 以内的 UTF-8 文本、Markdown 和 HTML 可在书房阅读。HTML 转为正文，交互脚本不执行。Office 文件需下载。学习资料不会公开。
- 「文件管理」是独立的房主文件库，可拖放或多选压缩包、Office、WPS、PDF 等文件。默认单文件 500 MB，可在「调整上限」保存 1–16384 MB 的整数。这里 1 MB 按 1024² 字节计。列表支持搜索、查看完整路径和按原名下载。删除会永久移除文件及其分片。
- 学习资料、相册和音乐的上传上限仍为每个文件 256 MB，照片生成 WebP 展示版和缩略图。上传音乐时需系统能找到 ffprobe。音乐设为公开并勾选「加入播放列表」后即可在右侧喇叭播放。可按季节、日夜选择曲目，在站点设置中选择默认音量和播放模式。
- 留言与评论集中在「审核」，可以按类型筛选。审核通过后才公开。旧留言迁移后进入待审。真实来信为空时显示带「示例」字样的明信片。项目支持独立 GitHub 链接，示例项目可在「项目」页顶部关闭。
- 功能、分组和单项权限同时满足才会公开。关闭父栏目会同时关闭子入口。隐藏下载按钮并不能阻止他人保存已经展示的画面。修改权限后刷新已打开的预览页。

## 在哪里修改

| 目录 | 内容 |
| --- | --- |
| frontend/src/app | 导航、首页和统一请求函数 |
| frontend/src/scene | 画面分层、四季、昼夜、人物关节、衣装与转场 |
| frontend/src/reader | 书桌与阅读器 |
| frontend/src/loft | 阁楼物件、手账、相册和项目 |
| frontend/src/library | 文章分段器、项目入口 |
| frontend/src/mail | 明信片、投递和 PNG 排版 |
| frontend/src/study | 管理员登录、文章编辑、资源管理、审核、权限和备份 |
| frontend/public | 场景资源、Vue 和 PixiJS 及其许可证 |
| backend/app | 入口、请求依赖、数据表、初始样例和路由 |
| backend/data | 运行时数据库，勿作为静态资源发布 |
| backend/tests、frontend/tests | API 与浏览器集成测试 |
| docs | [FastAPI 阅读路线](docs/FastAPI学习路线.md)、[验收说明](docs/验收说明.md) 和截图 |

前端采用按功能分组的 Vue 模板和脚本。改 HTML 模板、脚本清单、图片清单后运行 `backend\.venv\Scripts\python.exe frontend\build.py` 并刷新浏览器。入口 index.html 是生成文件。修改现有 JS、CSS 后可直接刷新，修改后端后重新启动。Prettier 仅用于源码排版，不参与启动。

## 数据与边界

「文件管理」使用数据目录下的 files 文件夹。后台上传的文件以随机 ID 命名，SQLite 保存原名、上传进度和每片的 SHA-256。书房 ZIP 备份和恢复不包含这个独立文件库与上限设置。完整备份时需要同时保存数据库和 files 文件夹，切勿将此目录作为静态资源开放。

打开文件管理时自动扫描服务器目录及其子目录。页面可见时每 5 秒刷新，手动刷新和回到标签页也会同步。通过 SSH、SFTP 等放入的普通文件保留原路径和文件名，可按相对路径搜索。请确保博客服务账号能进入子目录并读取文件。链接和特殊文件不会列出。直接在服务器移走文件后，列表会移除对应项。在后台点击删除并确认会永久删除磁盘上的原件。

通过本机地址或 HTTPS 打开书房。上传按 1 MB 分片，最多 4 个 Web Worker 并行处理。刷新或重新登录后，选择相同原文件即可补传缺片，同名不同内容会单独保存。支持选择保存位置的浏览器还可并行下载，离开前先按暂停，续传时重新选择上次保存的文件。普通下载由浏览器管理。分段读取采用 [Starlette FileResponse](https://www.starlette.io/responses/#fileresponse)，并行下载使用 [文件写入接口](https://developer.mozilla.org/en-US/docs/Web/API/FileSystemFileHandle/createWritable)。

文件传输专项测试可在构建前端后运行 `python frontend/tests/files.py`。在 PowerShell 中先执行 `$env:CHECK_LARGE="1"` 可同时测试 500 MB 文件。测试使用临时数据库，模拟保存对话框并在浏览器私有文件系统中核对下载结果。

首次启动自动建表，空库会导入样文。数据库、上传文件和快照分别位于 backend/data 下的 rainwave.sqlite3、media、snapshots。首次迁移保留原有账号和文章编号。仓库只含样例和静态素材，线上文章、音乐、照片和密钥独立存放。

书房可以创建、下载和恢复本机生成的 ZIP 备份。恢复会覆盖业务内容，开始前自动备份当前版本。备份含私有笔记、对话和文件，请保存在私人目录。完整搬迁时停止服务后复制整个 backend/data 目录，其中还包括密码校验信息和会话，切勿公开。

## 两个助手

- 房主对话、生成摘要和润色使用 agnes-3.0-flash。通过 start.ps1 启动时，系统使用当前 Windows 账户解密本机 `%LOCALAPPDATA%/RainWave/owner-credential.dpapi`。配置文件位于项目与站点备份之外。更换密钥可在 PowerShell 执行下方命令后重启服务。
- 可通过进程环境变量 RAINWAVE_AI_URL、RAINWAVE_AI_KEY、RAINWAVE_AI_MODEL 指定其他兼容服务。URL 需填写完整的 Chat Completions 端点。可通过 RAINWAVE_AI_PROXY 配置专用代理。本机启动脚本检测到 127.0.0.1 的 7897 代理端口时仅为房主模型设置代理。
- 房主发送消息时，服务会向模型发送最近 12 条消息。点击辅助写作会发送当前正文，生成结果需要手动采用。书房对话会保存在本地 SQLite 中。
- 「润万物」由房主 AI 页顶部控制开放权限。游客端只用本地 Qwen3，最近 6 条对话随请求临时传入，关闭或刷新页面后不保留。关闭站内搜索会同时关闭小助手的文章检索。来访者每个地址每分钟最多 10 次。生成结果可能不准确，文章入口由服务端提供。
- 当前电脑已安装可选依赖 llama-cpp-python 0.3.19。权重和许可文件存放在 backend/data/models，可从 [Qwen 官方仓库](https://huggingface.co/Qwen/Qwen3-0.6B-GGUF) 获取 Qwen3-0.6B-Q8_0.gguf。未安装本地模型或推理依赖时，游客端仍可检索站内文章，不会自动使用房主 API。
- 可选 RAINWAVE_TOTP 开启房主动态验证码。请自行保管验证器密钥。

```powershell
$dir = Join-Path $env:LOCALAPPDATA 'RainWave'
New-Item -ItemType Directory -Force -Path $dir | Out-Null
Read-Host '输入新密钥' -AsSecureString | ConvertFrom-SecureString | Set-Content -LiteralPath (Join-Path $dir 'owner-credential.dpapi') -Encoding ascii
```

## Linux 部署

使用 Python 3.12、ffprobe、Nginx 和 systemd。构建和启动流程使用以下目录。

- 在 /opt/rainwave-web/venv 安装 backend/requirements.txt，应用代码按 Git 提交放入 releases 子目录。在版本根目录执行 `python frontend/build.py --release`，将 current 软链接指向该版本。发布模式合并 JS 和 CSS，文件名带内容摘要。
- 使用独立系统用户 rainwave-web。将初始化过房主密码的 SQLite 数据库和 media 置于 /var/lib/rainwave-web，目录仅该用户可访问。生产启动在缺少密码时会失败。通过 /etc/rainwave-web/owner.env 单独设置模型环境变量，仅允许 root 读取。线上游客版只用站内检索和操作问答。
- 使用 deploy/rainwave-web.service 启动单进程服务。deploy/rainwave.inc 是当前域名的 HTTPS 虚拟主机片段，依赖宿主已定义的 rainwave_general 和 rainwave_per_ip 限流区。使用其他域名时同步调整后端允许的 Host。
- 发布前备份数据及 Nginx 配置。先在回环地址验证接口、媒体和权限，执行 `nginx -t` 后平滑重载。回滚时须保留切换后新增的内容，并核对数据库版本与应用兼容性。

更多测试方法见 [验收说明](docs/验收说明.md)。
