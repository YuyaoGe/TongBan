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

## 2026-11-19（晚）v0.2.0：选孩子写需求、活动反馈（图片/视频/文字）、幼儿档案页
用户转来的新需求（L.S.H.）：①孩子在下面列不下怎么办；②教师能否输入一些需求；③孩子做完后的图片、视频或文字反馈。另有早先的问题：资料库里看不到头像。

**1. 选孩子（列不下）**
- `components/tongban/ChildPicker.tsx`：搜索（名字/编号/场景/兴趣）+ 月龄段筛选（全部 / 0–1 / 1–2 / 2–3 / 3–6 岁，带人数）+ 自适应列数的头像网格，固定最大高度内滚动。欢迎页和档案页共用。

**2. 老师写需求**
- 欢迎页点孩子不再直接发送固定话术，而是展开：孩子信息卡 + 4 个快捷需求（点一下填入，可改）+ 需求输入框（⌘/Ctrl+Enter 发送）+“记录活动反馈”。
- 发出去的消息格式：`【咨询对象】小安（child_016，24 个月，托育活动）` + `【老师的需求】…`；提示词要求按老师写的需求回答，并先查档案和过往反馈。

**3. 活动反馈（图片 / 视频 / 文字）**
- 弹窗 `FeedbackDialog`：活动名称、完成度 / 接受度 / 情绪（分段选择）、文字记录、照片和视频（可多选、可拖入）。
- 媒体处理 `feedbackMedia.ts`：图片生成缩略图并压到 1280px；视频用 `<video>+<canvas>` 均匀抽 4 帧。
- 存档（主进程）`main/tongban/feedbackStore.ts` + IPC `tongban.feedback.{list,add,delete,open_media}`：`userData/tongban/feedback/<childId>/records.json` + `<recordId>/` 原图原视频；同时以“笔记”写进“幼儿档案”知识库（标题“观察反馈 小安 时间 活动”），助手检索得到。
- **踩坑：图片到不了模型**。pi-durable 运行时的输入只有文字（`InputDraft { text }`），图片附件会被转成“请用工具读这些路径”，而老师端已禁用 read 工具 → 助手回答“附件打不开”。解决：保存反馈时由主进程直接调用百炼视觉模型（`main/tongban/vision.ts`，qwen3.8-flash，OpenAI 兼容接口，最多 12 张），把照片和视频帧转成逐张客观描述（只写看得到的、不诊断、画面多人时注明无法确定），存进记录 `visualNotes`、写入知识库，并随反馈消息发给助手。实测：正确描述出“单人肖像 + 两帧只有橙色球的空镜头”，并说明看不到轮流过程；助手据此只把老师文字当证据。
- “保存并让助手调整方案”：保存后自动发一条 `【活动反馈】…` 消息；“仅保存到档案”不发。

**4. 幼儿档案页（头像 + 完整信息）**
- 侧边栏新增入口“幼儿档案”（id `children`，`/app/children?childId=…`），启动时自动给旧配置插入该入口。
- 左侧：搜索/筛选 + 头像列表（显示反馈条数）；右侧：信息卡、记录反馈、活动反馈时间线（标签、缩略图可点开原文件、画面观察可展开、可删除）、五大领域观察（观察状态着色、支持条件）、沟通/支持/过敏/限制/最近状态、交付资料中的观察摘录。
- 会话顶部“当前咨询”卡片新增“记录反馈”“查看档案”。
- 数据：`scripts/import_children.py` 把五大领域、沟通支持、照护要求、摘录等也写进界面数据。

**5. 打包与发布**
- 版本 0.2.0。打包输出改到项目外 `../.build-output`：之前输出在 `tongban/dist`，后打的平台会把先打的平台安装包一起打进 asar（v0.1.0 的 Windows 包 1.1 GB 里其实带着整个 mac 应用）。现在 mac dmg 361 MB、Windows 安装版/便携版各 302 MB。
- 本机 `/Applications/童伴.app` 已升级到 0.2.0（保留原有数据，侧栏自动出现“幼儿档案”）。
- 验证：两套类型检查 0 错误；开发版实测搜索“球”→5 人、3–6 岁→7 人；选中小安写需求；反馈弹窗上传照片 + webm 视频 → 落盘、写知识库、画面识别、助手回复引用画面观察；档案页显示反馈与画面观察。

## 2026-11-19（夜）v0.3.0：幼儿资料页、首次启动填写 API Key、安装包去除隐私信息

**隐私事故与处理**
- 发现 v0.1.0 / v0.2.0 的安装包把 `tongban/.env`（含开发用百炼 Key）打进了 `app.asar`。仓库源码从未包含 Key（`git grep` 全历史为空），仓库为 private。
- 处理：立即删除 GitHub Releases 上 v0.1.0、v0.2.0 的全部 6 个安装包；建议在百炼控制台作废该 Key 并换新。
- 根治：
  - 打包过滤 `!.env`、`!.env.*`、`!**/tongban.config.json`；
  - 新增 afterPack 钩子 `scripts/packaging/tongban-secret-check.js`：扫描 asar 与资源目录，发现 `.env` / `tongban.config.json` / 形如 `sk-…` 的 Key（前面不紧挨字母、含数字）/ 与本机 `.env` 中 Key 完全一致的字符串，就中止打包。第一次跑出现 `task-progress`、`ask-user` 之类误报，已收紧规则。
  - v0.3.0 mac/win 包均通过检查，asar 中无 `.env`。

**首次启动填写 API Key**
- `TongbanBootstrapService`：没有 Key 时不再提前退出，服务商、模型、育儿助手照常配置；知识库导入（需要向量化）推迟到有 Key 之后。
- 新方法 `hasApiKey()` / `setApiKey()`：先请求百炼 `/models` 校验（401/403 → “Key 无效或没有权限”），再写 `userData/tongban.config.json`（权限 600）并替换服务商 Key，随后补做知识库导入。
- IPC `tongban.apikey.status` / `tongban.apikey.set`；界面 `components/tongban/ApiKeyGate.tsx`：不可关闭的“欢迎使用童伴”弹窗，提示获取方式（区分 sk- Key 与 LTAI AccessKey）。
- 实测（全新数据、无 Key）：弹窗出现 → 错误 Key 提示“无效或没有权限” → 正确 Key 通过，弹窗关闭，两个知识库 54 条全部完成索引。

**幼儿资料页**
- 档案页右侧改为每个孩子一页，五个分栏：概览（照护提醒、支持方向、最近状态 + 最近一次反馈、互动方式）/ 成长观察（五大领域、摘录）/ 活动反馈（时间线）/ 咨询记录（新 IPC `tongban.child.conversations`：按名字或 child_NNN 搜消息，列出相关会话，点击回到对话）/ 相关资料（按当前月龄匹配的课程卡片，可展开步骤与观察要点；原始资料.txt 全文）。
- 入口：欢迎页选中孩子后“查看资料页”；会话顶部卡片的头像、名字、“资料页”按钮；档案列表。
- 资料页“就 TA 提问”：`pendingChild.ts` 记下孩子 → 打开师幼互动；欢迎页可见则直接选中，否则 AgentPage 新开空会话再选中。
- 修：每次跳转都新开一个“幼儿档案”标签 → 幼儿档案、师幼互动与笔记一样复用已有标签。
- 修：会话详情面板里内置工具显示为 “cherry-tools · …” → 显示为“童伴 · …”。
- 数据：`gen_seed_data.py` 额外导出 `assets/children/courses.json`；`import_children.py` 带上原始资料全文。

## 2026-11-19（深夜）v0.4.0：新增孩子（图形界面录入，字段与交付画像对齐）
- 需求：老师能用界面新增孩子、上传头像，新孩子和交付的 30 名孩子资料对齐。
- 主进程 `main/tongban/childStore.ts` + IPC `tongban.child.{custom_list,save,delete}`：
  - 存 `userData/tongban/children/children.json`（原子写、权限 600），头像为 256px JPEG data URL；
  - 编号按 `max(30, 已有) + 1` 分配（child_031…）；出生日期 → 基准日月龄；名字与内置/已新增孩子重复时拒绝（对话里靠名字识别孩子）；
  - 按资料.txt 的八段结构生成画像全文（基本信息、五大领域含观察状态与支持条件、兴趣与互动支持、拟议支持方向、照护要求、最近状态、观察摘录、来源说明）；照护项留空时写“未知/未报告”标准措辞；
  - 写入“幼儿档案”知识库（标题“幼儿档案 child_NNN 名字（更新于 …）”）；编辑时按前缀删旧条目再写新条目。标题带时间是因为旧文件清理失败时同名会冲突（开发环境实测出现过 failed）。
  - 没填 Key 之前新增的孩子，知识库建好后由 `reindexCustomChildren()` 补写。
- 界面：
  - `ChildFormDialog`：头像上传（居中裁方、256px）、基本信息、五大领域（每领域可增删观察项，状态三选一，“在支持下表现”时填支持条件）、互动支持、支持方向（每行一条）、照护要求、最近状态与观察摘录；
  - 孩子列表改为“内置 + 新增”的动态列表（`useTongbanChildren()` 订阅），欢迎页、档案页、会话顶部卡片、文字中识别孩子都会包含新孩子；
  - 入口：幼儿档案页头部“新增孩子”、欢迎页筛选栏旁“新增孩子”；新增孩子在列表里带“新增”标记，资料页有“编辑”“删除”。
- 提示词：说明老师可新增孩子（031 起），名册查不到要按名字再检索档案。
- 验证：重名“小乐”被拒；新增“小桃”（上传头像、兴趣、两条领域观察、支持方向、鸡蛋过敏）→ 资料页正确；编辑后知识库条目 completed、旧条目清掉；资料页“就 TA 提问”预选小桃 → 助手检索到档案，回答引用安抚巾、兴趣和鸡蛋过敏；删除后本地与知识库都清空。打包两平台均通过密钥扫描（mac 363 MB / win 302 MB）。

## 2026-11-19（深夜续）v0.5.0：批量管理与 AI 批量导入
- 需求：批量删除 / 增加 / 修改；把乱七八糟的文字或文件扔进去，或让 AI 读一个目录，自动按固定格式建档并配上头像。
- 主进程 `main/tongban/childImport.ts`：
  - 文本提取：txt/md/csv/tsv/json 直接读；docx/xlsx/pptx/od* 用 officeparser；pdf 用 `utils/pdf`；doc 用 word-extractor。
  - AI 抽取：百炼 qwen3.8-flash，`response_format: json_object`，系统提示词规定字段结构（与画像一致）、不编造、日期规范、只有年龄填 ageMonths、自理能力归入发展观察而非照护、临时状况放最近状态。长文本按空行切块（每块 ≤14000 字），3 路并发；同名结果合并。
  - 头像：资料里点名的文件 > 同子文件夹唯一图片/名为“头像” > 文件名含孩子名字；Electron nativeImage 居中裁方 256px JPEG。
  - 目录规则：直接子文件夹 = 一个孩子；根目录散文件各自整理；最多 400 个文件、3 层。
  - 只产出草稿；`saveImportDrafts` 确认后写入：create 新建，update 合并进已新增的同名孩子（新资料优先，已有内容补空，观察项与摘录追加去重，原观察日期保留）。
- `childStore`：`recordToInput`、`deleteCustomChildren`、`patchCustomChildren`（覆盖/追加两类字段）；已带“观察日期”的状态不再改写日期；`extraNotes` 支持多条摘录。
- IPC：`tongban.child.{pick_files,pick_dir,import_text,import_dir,import_save,delete_many,patch_many}`。开发期 `TONGBAN_TEST_PICK_DIR` 可让选目录直接返回测试目录（打包版忽略）。
- 界面：`ChildImportDialog`（来源两种 → AI 整理 → 预览可改名/日期、展开看整理结果、状态徽章 → 保存）；`ChildBatchEditDialog`；档案页“新增孩子 / AI 批量导入 / 批量管理”，批量模式勾选（只能勾新增的）、全选、批量修改、批量删除；欢迎页增加“AI 导入”。弹窗宽度改为 `w-[min(880px,94vw)]`（默认 sm:max-w-lg 会把右侧状态挤出去）。
- 实测（/tmp 测试目录：两个子文件夹、聊天记录、CSV 名册、三张图片）：11 秒整理出 6 个孩子，朵朵/阳阳/糖糖头像匹配正确，糖糖/豆豆/阳阳按年龄推算出生日期；保存后知识库 6 条 completed。粘贴文字：朵朵识别为“更新”并合并新观察、保留头像；小乐判为与内置重名；小雪缺年龄判为待补充。批量修改 6 人班级与摘录成功；批量删除同步清除知识库条目。两平台打包通过密钥扫描。

## 2026-11-23 v0.6.0：长期记忆（摘要线 + 原文线）
- 需求：对话与反馈之外加一层“按天 / 按周压缩的摘要”，但不影响原有数据；摘要与原文并行，由助手自己选看哪条。
- 设计：两条线都放进“幼儿档案”知识库，助手用现有的 kb_search / kb_read 就能查，不新增工具、不改运行时。
  - 原文线：活动反馈（原本就在，标题“观察反馈 …”）+ 新增“对话原文 小夏 child_023 日期 时间 会话名”（按孩子 × 日期 × 会话切段；老师当天提到这个孩子的会话才收；单条消息超 6000 字截断）。
  - 摘要线：“记忆摘要·日 小夏 child_023 2026-11-19”（≤350 字，固定五栏：当天概况 / 孩子表现 / 老师关注 / 已给建议 / 待跟进，每条带 [F1][C1] 出处）；“记忆摘要·周 … 2026-11-16至2026-11-22”（≤450 字，按五大领域写变化，由日摘要合并，只有一天时直接沿用日摘要不再调模型）。摘要末尾列出引用的原文标题，助手可顺着标题查原文。
  - 本地状态 `userData/tongban/memory/<childId>.json` 记录每段原文的指纹，原文没变不重复调模型；原文变了只重算那一天和那一周；会话或反馈删除时撤掉对应条目。
  - 触发：启动后 20 秒、之后每 30 分钟、保存或删除反馈后 1 分钟、填写 API Key 后 5 秒，以及资料页“立即整理”。模型用默认的 qwen3.8-flash，关闭思考。
- 提示词新增“长期记忆：摘要和原文两条线”：问近况 / 趋势 / 排新方案先看周摘要再看日摘要；要原话、具体数字、完整方案，或摘要含糊、与老师说法对不上时查原文并以原文为准；最近一两天可能未整理，直接查原文。
- 文件：`main/tongban/memory.ts`（新）、`shared/tongban/roster.ts`（内置 30 人编号与名字，`scripts/import_children.py` 同步生成）、IPC `tongban.memory.{get,rebuild}`、资料页新增“成长记忆”栏（`components/tongban/MemoryPanel.tsx`）；删除孩子时一起清掉记忆。
- 实测（开发配置，4 个孩子有历史记录）：启动后自动整理出 4 份日摘要、4 份周摘要、5 段对话原文，知识库条目均为 completed。问“小夏这段时间整体怎么样”→ 助手先检索“小夏 child_023 记忆摘要”，再读当天对话原文补细节；问“我当时反馈原话、方案 B 怎么做”→ 直接检索反馈并 kb_read 对话原文，回答注明依据（周摘要、日摘要、反馈原文）。
- v0.6.0 已发布：GitHub Release（TongBan-0.6.0-mac-arm64.dmg / win-x64-setup / win-x64-portable），/Applications/童伴.app 已升级到 0.6.0。

## 2026-11-30 v0.6.1：修复 Windows 启动报错 “Failed to load native binding”
- 现象：Windows 版（便携版）一启动就弹出主进程错误 “Failed to load native binding”。
- 原因：安装包在 Mac 上交叉打包。pnpm 的 supportedArchitectures 只装本机系统（os: current），node_modules 里只有 darwin 版的原生预编译包；童伴精简打包钩子又去掉了 Cherry 原本的缺包检查，于是 Windows 包里缺了 7 个包：@firecrawl/anydoc、@img/sharp、@napi-rs/canvas、@napi-rs/system-ocr、@node-rs/xxhash、node-screenshots 的 win32-x64 版和 @aiany/sqlite-vec-windows-x64。之前所有 Windows 包都有这个问题。
- 修复：新增 `scripts/packaging/tongban-fetch-prebuilds.js win32 x64`，按本机同族包的版本号从 npm 下载 Windows 版解压到 node_modules（不改 lockfile、不重装）；`tongban-pack.js` 恢复 `assertPrebuiltPackages`，目标平台缺原生包时直接让打包失败。
- 在 Mac 上打 Windows 包前先运行：`node scripts/packaging/tongban-fetch-prebuilds.js win32 x64`（换新机器或重装依赖后需要再跑一次）。
- `release-history.json` 补上 0.6.0、0.6.1（electron-vite 构建会校验当前版本必须在里面，且每条要有完整的中英标记和 `<!--LANG:END-->`）。
- 校验：Windows 包 app.asar.unpacked 里 8 个 win32 原生文件齐全；两平台密钥扫描通过。本机无 Windows，未实机启动。

## 2026-12-02 演示数据
- 新增 `data/demo/懒羊羊/`：头像 + 基本信息登记表 + 11 月观察记录 + 家长沟通记录，用于录制“AI 批量导入 → 选文件夹”演示视频。说明见 `data/demo/README.md`。
