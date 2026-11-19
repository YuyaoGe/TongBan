# 开发日志

## 2026-11-19

### 上午 / 需求整理
- 阅读 4 份原始材料（录音转写、课题三任务书、项目申报书、课题3 PPT），整理出需求文档 v0.1（`docs/需求文档_v0.1_初稿.md`）。
- 原始材料归档到 `docs/source/`。

### 下午 / 技术路线调研
- 用户要求先用 API（阿里云百炼，OpenAI 兼容，模型 `qwen4-max`）。查阅官方文档确认：
  - Base URL（北京）：`https://dashscope.aliyuncs.com/compatible-mode/v1`；鉴权用 `sk-` 开头的百炼 API Key（环境变量 `DASHSCOPE_API_KEY`）。
  - qwen4-max：输入文本/图像/视频，支持 Function Calling、并行工具调用、流式、JSON Schema；默认 `enable_thinking=true`；上下文 100 万 Token；10 元/30 元每百万 Token。
  - Embedding：`text-embedding-v4`（默认 1024 维，单批 10 条）。
- 用提供的 `LTAI5t…` 实测：`401 invalid_api_key`。原因：这是阿里云 AccessKey ID，不是百炼 API Key。**阻塞项**，待用户在百炼控制台创建 API Key。
- 开始用 Python 写轻量 harness（`app/config.py`、`db.py`、`llm.py`、`textsearch.py`），未完成即被用户中断。
- 用户提出改用 Cherry Studio 作为底座并“完全改造”。浅克隆 `CherryHQ/cherry-studio@6b35178` 调研：
  - Electron 45 + React 19 + Tailwind 4 + shadcn；TS 约 76 万行；Node 24 + pnpm。
  - 可复用：百炼服务商、知识库流水线（sqlite-vec + BM25 混合检索）、工具调用框架、流式对话 UI、drizzle 迁移、apiGateway。
  - 许可证 AGPL-3.0 —— 衍生作品须开源，已列为首要待确认事项。
- 输出改造计划：`docs/改造计划_基于CherryStudio.md`。

### 待用户确认后再开工
- AGPL 能否接受、桌面形态能否接受、产品名称、有效的百炼 API Key。

## 2026-11-19（续）P0 开工

### 决策（用户确认）
- 接受 AGPL-3.0 开源；接受桌面形态；产品名“童伴”；可安装环境。
- qwen4-max 太贵，默认改用便宜模型。实测（北京地域 Key）：`qwen3.8-flash`、`qwen3.7-flash`、`qwen-flash`、`qwen3.7-plus` 均可用；`qwen3.8-flash` 支持**图像输入 + 工具调用**，定为默认对话模型；`text-embedding-v4` 可用。

### 环境
- Node 24.18.1 装在 `~/.local/opt/node24`（用户目录，不动系统）；pnpm 12.6.0；npm 源用 npmmirror。
- Fork：`tongban/`（`upstream` = CherryHQ/cherry-studio@6b35178，工作分支 `tongban-main`）。`pnpm install` 成功。
- 本机开发踩坑：
  - `prepare` 里的 `prek install`（git 钩子工具）未安装 → 从 `prepare` 去掉。
  - `system-speech` Swift 原生编译在受限环境失败、`download:binaries` 下载 mise/bun/uv/rg → 从 `dev` 脚本去掉（语音不需要；binaries 后续按需）。
  - 在 WorkBuddy 终端里启动需 `unset ELECTRON_RUN_AS_NODE`，并加 `--noSandbox`；正常从系统终端启动不需要。
  - electron-vite 每次构建会清空 `out/`，被本地安全删除保护拦截 → 加 `TONGBAN_KEEP_OUT=1` 开关跳过清空。
- 原版 Cherry Studio 在本机成功启动（P0 基线达成）。

### 自动连接百炼（用户反馈：首次启动不应出现 CherryIN 引导页）
- 新增 `src/main/tongban/TongbanBootstrapService.ts`（主进程生命周期服务，`onInit` 阶段在窗口加载前执行，幂等）：
  - Key 来源：环境变量 `TONGBAN_DASHSCOPE_API_KEY`（开发期写在 `tongban/.env`，已被 git 忽略），或 `userData/tongban.config.json` 的 `dashscopeApiKey`（安装包使用）。
  - 启用 `dashscope` 服务商，改名“阿里云百炼”，Base URL 改为 `https://dashscope.aliyuncs.com/compatible-mode/v1`（Cherry 内置的是千问国际平台域名）。
  - 注册模型：qwen3.8-flash（默认）、qwen3.7-plus、qwen4-max（标注较贵）、text-embedding-v4。
  - 设默认对话/压缩/快捷/翻译模型；内置默认助手从 `cherryai::qwen` 改指百炼模型。
  - 关闭数据收集、写入隐私协议版本、引导状态置为 completed → 不再出现欢迎页。
- 用全新用户数据验证：数据库中 dashscope 已启用、4 个模型已注册、默认模型 `dashscope::qwen3.8-flash`、引导状态 completed。
- 提交：`tongban@d3e3500`。

## 2026-11-19（续）P2 裁剪第一批：侧边栏只留“工作”和“课程资源库”
- 用户反馈：仍能看到绘画、翻译等无关功能；“对话”和“工作”只保留“工作”。
- 删除页面与路由：对话（home/chat）、绘画、翻译、市场、代码工具、笔记、浏览器、小程序、启动台、更新说明、定时任务；同时删掉对应失效的测试文件。
- 侧边栏定义（`src/renderer/utils/sidebar.ts`）只保留 `agents`（工作）与 `knowledge`（课程资源库）；默认快捷方式同步修改；`TongbanBootstrapService` 启动时清理旧配置里残留的入口。
- 模型设置去掉“翻译模型”“绘画模型”两行。
- 启动台兜底（新标签、空状态）改为打开“工作”。
- Bug：弹窗报 `Cannot read properties of undefined (reading 'routePrefix')`。原因是侧边栏运行时、会话导航等通用代码仍按 id 无条件读取“对话（assistants）”的路由定义。修复：在 `sidebar.ts` 中把 assistants 作为“仅内部”定义保留（不显示、不可固定），其余已删入口没有被无条件读取的地方（已全量 grep 确认）。
- 验证：`tsrs` 渲染进程与主进程类型检查均 0 错误；重启后日志中无 ErrorBoundary 渲染错误。
- 提交：见 `git log`（refactor(sidebar)）。
- 后续裁剪（未做）：设置页中的无关分组（划词、截图、语音、小程序、代码执行、订阅、云同步等）、主进程对应服务、内置 Cherry 助手/技能、语言包。

## 2026-11-19（续）默认智能体、品牌图标与界面风格
- 用户反馈：启动后默认是“产品经理/产品反馈”等 Cherry 内置角色；要求按童伴场景改造，并有自己的 UI、图标和风格。
- 原因：Cherry 的种子程序（seeder）会创建“Cherry 小助手”“产品反馈”两个内置智能体，新建标签页默认落到它们。
- 改动：
  - 停用种子：CherryAssistant、CherryAssistantInstructionsUpgrade、CherrySupport、MiniApp、ScheduledTasksShortcut。
  - `TongbanBootstrapService` 创建唯一内置智能体 **“童伴 · 师幼互动助手”**（id `tongban-teacher`，运行时 `pi-durable`，默认模型 qwen3.8-flash）及一个初始会话；每次启动按代码同步名称与提示词。
  - 系统提示词在 `src/shared/tongban/agent.ts`：服务对象是老师；排活动方案（每个活动含领域、月龄、步骤话术、观察要点、安全提示、来源）；记录观察；根据反馈调整；硬规则：适龄、屏幕禁令、不诊断、隐私、中文。
  - 欢迎页 `TongbanWelcome`：Logo + “今天想为哪个孩子安排活动？” + 四个场景卡片（点击即发送）。
  - 主题 `src/renderer/assets/styles/tongban.css`：奶油底色 #FFFAF2、鼠尾草青绿主色 #2F9C8A、杏橙 #F2A65A 点缀、圆角加大、中文优先字体（苹方/鸿蒙/思源）。默认主色偏好同步修改，旧数据自动迁移。
  - 图标：`design/icon/tongban-logo.svg`（发芽的笑脸），已生成 icns/ico/png，替换应用图标、托盘图标、logo；窗口标题改为“童伴”。
  - 导航：师幼互动（HeartHandshake）、课程资源库（BookOpenText）；输入框提示、服务商名“阿里云百炼”改为面向老师的中文。
- 验证：两套类型检查 0 错误；全新数据启动，库中只有童伴智能体；截图见 `design/screenshot-v0.2.png`。
- 提交：`865a87a`。
- 已知遗留：英文语言包未完全同步；设置页仍有 Cherry 分组；“添加智能体”向导、智能体详情面板中仍有 Claude Code / Pi 等运行时选项。

## 2026-11-19（续）换用吕姗珊交付的 30 名儿童画像、加头像卡片、按“育儿助手”改文案
- 用户要求：①软件整体叫“童伴”；②新增的智能体不叫“新增智能体”，叫“新增育儿助手”；③儿童数据换成 `Downloads/儿童画像交付_头像与资料/`（30 个 `NNN_名字/{头像.png,资料.txt}`）；④每次咨询要显示孩子头像和基础信息；⑤三张外部图片替换三个孩子的头像。
- 数据管线：
  - 交付目录原样归入 `data/source/儿童画像交付_头像与资料/`。
  - 新增 `scripts/import_children.py`：解析 `资料.txt` → `data/seed/children/child_0NN.json`（结构化）+ `data/kb/children/0NN_名字.md`（知识库）+ `00_幼儿名册.md`；头像居中裁成方形（内缩 12% 去水印）、缩到 256px JPEG。
  - 头像覆盖：把图片放进 `data/source/头像覆盖/<child_id>.jpg` 即可替换。三个被随机抽中的孩子：child_026 小川（48 月龄）、child_016 小安（24 月龄）、child_023 小夏（35 月龄）。
  - `scripts/gen_seed_data.py` 改为只生成课程，避免覆盖新画像。
- 年龄：交付数据覆盖 0–72 月龄，`age_band` 增加“3–6 岁”，与录音“0–6 岁”口径一致。
- 界面：
  - `renderer/components/tongban/children.ts`：打包 30 个头像与精简信息，`currentAge()` 按年龄基准日推算今天年龄。
  - 欢迎页：Logo + 引导语 + 4 张场景卡 + 按 0–1/1–2/2–3/3–6 岁分组的头像墙，点一个孩子就直接发起咨询。
  - `ChildFocusBar`：会话顶部“当前咨询”卡（头像、姓名、当前年龄、编号与场景、兴趣、支持方向、过敏提醒）；多人时头像可切换。
  - 卡片背景不透明 + 下边框，压住下方滚动的消息，避免半截字。
- 文案：全站 151 处“智能体”→“育儿助手”，新增入口改为“新增育儿助手”；输入框示例改为新名单（小乐 29 个月）。
- 品牌：`app.setName('童伴')`、`productName: 童伴`、`appId: cn.ac.ict.tongban`、托盘/图标、崩溃上报改 Tongban。
- 隐私与外部链接：头像菜单只留外观/关于童伴/设置；应用菜单帮助只留“关于童伴”；关闭自动更新、官方公告、CherryIN 同步、模型目录在线更新；服务商列表只显示百炼 + 本地 + 自建；设置只留 7 项并加路由守卫。
- 生成质量修复：
  - 会话命名沿用 `cherryai::qwen` → 报 “CherryAI client secret is not configured”，启动时改指百炼模型。
  - pi 运行时在每次工具调用前会写一句英文旁白，最终回复里会混进英文；渲染层裁掉“最后一次工具调用之前的文字”。
  - 老师端不需要命令行：禁用 `bash/powershell/read/write/edit/codemode`。
  - 删除全部会话后列表变“暂无任务”，启动时自动补一个空白会话。
- 验证：两套类型检查 0 错误；空数据启动 → 30 张头像全部加载；点小安 → 顶部卡片出现，模型检索档案与课程库，回复里带观察要点/安全提示/来源。
- 提交：`tongban@f7c7f43`；项目根目录新建独立仓库 `dab52d2`（docs/data/scripts，忽略 tongban/）。
- 遗留：三张替换用的图片是网络图片，正式演示若要对外发布需确认素材授权；课程卡片目前只覆盖 6–36 月龄，3–6 岁段缺资源。

## 2026-11-19（续）打包与安装
- 打包配置：新增 `tongban/electron-builder.tongban.yml`（继承主配置，`publish: null`、`npmRebuild: false`，extraResources 增加 `../data/kb → Resources/kb`），新增精简钩子 `scripts/packaging/tongban-pack.js`：只按目标平台过滤原生包并重编 better-sqlite3，跳过 Cherry 的 Swift 语音 helper、划词面板、mise/bun/uv 下载。
- 版本：`0.1.0`；需在 `resources/cherry-studio/release-history.json` 里补一条同版本说明，否则构建脚本的版本校验会拦下。
- 安装包体积：`--dir` 时如不清理 `dist/`，会把上一轮的 dmg/exe 打进新包的 asar（体积翻倍到 1.8G）；已在钩子里加 `!dist/**`。
- 产物：`童伴-0.1.0-arm64.dmg`（473M）、`童伴-0.1.0-x64-setup.exe`、`童伴-0.1.0-x64-portable.exe`（各约 1.0G）。
- macOS 安装：复制到 `/Applications` 后需 `codesign --force --deep --sign -`（未签名），否则 Gatekeeper 报“code has no resources”。已安装并在 `/Applications/童伴.app` 运行。
- 应用名：`app.setName('童伴')`，用户数据目录 `~/Library/Application Support/童伴`，`tongban.config.json` 放百炼 Key。
- 界面调整：左侧列表头按钮由“新增育儿助手”改为“新任务”；启动时清理非内置的多余智能体。
- 代码已推送到 https://github.com/YuyaoGe/TongBan （main），Release v0.1.0 上传 dmg 与 Windows 安装包。
- 未做：Linux 包（用户明确不需要）；Windows 安装包未签名；体积仍偏大（1.2G 未压缩），后续可剔除未用的重型依赖。
