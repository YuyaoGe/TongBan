# 基于 Cherry Studio 改造「师幼互动智能体」— 调研结论与改造计划

> 版本 v0.1 ｜ 2026-11-19 ｜ 状态：**待确认后开工**
> 调研对象：`https://github.com/CherryHQ/cherry-studio`，main 分支 `6b35178`（2026-11-19），版本 2.2.2
> 本地调研副本：`/tmp/cherry-studio`（浅克隆，开工时会重新 fork 到项目目录）

---

## 1. 调研结论（先说结论）

| 维度 | 实际情况 | 对我们的影响 |
|---|---|---|
| 产品形态 | Electron 45 桌面应用（React 19 + Tailwind 4 + shadcn，`@cherrystudio/ui`），主进程 + 渲染进程 | 界面本质就是 HTML/React，满足“HTML 界面”；交付物是桌面安装包，不是网页 |
| 规模 | 1.37 万个文件；TS 代码约 **76 万行**（main 28 万 / renderer 34 万 / packages 14 万）；`src` 80MB | **裁剪工作量大**，必须分期、每步可编译可运行 |
| 工具链 | Node **24.18.1**、pnpm（版本锁定）、electron-vite、drizzle-orm（SQLite 迁移）、Vitest、Oxlint | 本机现为 Node 22、无 pnpm，开工前要装 |
| 许可证 | **AGPL-3.0**（社区版）；免除 AGPL 需联系 bd@cherry-ai.com 买商业授权 | **最大风险，见 §8-1**：改造后的软件也必须以 AGPL 开源，交付/部署给他人使用时须提供源码 |
| 可直接复用的“硬骨头” | ① 模型服务商层（含 `dashscope`/阿里云百炼，OpenAI 兼容，AI SDK v6）② 知识库全流水线（文件→Markdown→切块→Embedding→`sqlite-vec` 向量 + BM25 混合检索 + Rerank，含 PDF/DOCX/OCR 读取器）③ 工具调用框架（`registerBuiltinTools`，已有 `kb_search/kb_read` 知识库工具）④ 流式对话、消息渲染、工具调用展示 ⑤ SQLite + 迁移体系 ⑥ 本地 HTTP API 网关（`apiGateway`，可给讯飞/课题5 对接）⑦ MCP | 这些正好覆盖我们“RAG + 多模态对话 + 工具调用 + 本地数据”的底座，**省掉自研 RAG 和聊天 UI** |
| 我们不需要的 | 绘图、翻译/PDF 翻译、代码 CLI、浏览器/计算机控制、小程序、市场、笔记、划词助手、截图、云同步/WebDAV/坚果云/S3、多种 Agent 运行时（Claude Code / Pi）、OAuth、订阅、18 种语言、百余家模型服务商…… | 全部裁掉，见 §3 |
| 我们需要但它没有的 | 儿童画像、班级、活动方案（排课）生成与适龄校验、观察反馈闭环、按儿童的长期记忆（日志+摘要+回溯）、讯飞接口、模拟数据 | 新增，见 §4 |

**判断**：Cherry Studio 适合作为底座——它最值钱的是**知识库 RAG 流水线、模型接入层、工具调用和对话 UI**，正好是我们最费时间的部分。代价是：代码量巨大、工程规范重、AGPL 约束。所以策略是 **“Fork → 先改品牌 → 分批删 → 再加领域功能”**，每一步都保证能编译、能启动。

> 补充：qwen4-max 在 Cherry 的内置模型清单里还没有，但它的 OpenAI 兼容服务商支持手填模型 ID，直接填 `qwen4-max` 即可；Base URL 用 `https://dashscope.aliyuncs.com/compatible-mode/v1`。

---

## 2. 改造后的产品形态

**名称（暂定，待你定）**：童伴 · 师幼互动智能体（英文 `TongBan`，appId `cn.ac.ict.tongban`）

**用户**：托育老师（一位老师约 30 名幼儿）。儿童不看屏幕。

**一级导航（左侧栏，全部重做图标）**：

| 导航 | 内容 | 来源 |
|---|---|---|
| 互动助手 | 与智能体对话：查孩子、排方案、记观察、回溯历史；右侧面板显示当前孩子画像卡、检索到的课程资源、生成的方案 | 改造 `home`（聊天页） |
| 幼儿档案 | 班级/幼儿列表、画像详情（五大领域+行为特征+健康摘要）、画像变更历史、记忆时间线 | **新增** |
| 活动方案 | 方案列表/日历视图、方案详情（按上午/下午排课，含来源和适龄校验结果）、导出打印 | **新增** |
| 课程资源库 | 上传课程 PDF/PPT/视频元数据、按月龄×领域浏览、检索测试 | 改造 `knowledge` |
| 观察反馈 | 讯飞事件流（目前为模拟/手工录入）、评估结果、对画像的影响 | **新增** |
| 设置 | 模型（百炼 API Key、模型 ID、本地模型切换）、Embedding 模型、数据导入导出、关于 | 精简 `settings` |

---

## 3. 删除 / 保留清单

### 3.1 渲染进程页面（`src/renderer/pages`、`routes/app`）

| 模块 | 处理 | 说明 |
|---|---|---|
| `home`（聊天） | **保留并改造** | 变为“互动助手”；去掉话题分支、助手市场入口等 |
| `knowledge` | **保留并改造** | 变为“课程资源库”，增加月龄/领域元数据字段和筛选 |
| `settings` | **保留并大幅精简** | 只留：模型服务（仅百炼 + OpenAI 兼容本地）、默认模型、知识库/文件处理、数据、外观、关于 |
| `files`、`filePreview` | 保留（精简） | 资源预览要用 |
| `agents` | 先保留，评估后决定 | 若用它的 Agent 会话承载“互动助手”则保留，否则删 |
| `paintings`、`translate`、`code`、`browser`、`miniApps`、`marketplace`、`notes`、`launchpad`、`releaseNotes`、`scheduled-tasks` | **删除** | 与项目无关 |
| 子窗口 `quickAssistant`、`selection`、`screenshot`、`legacyUpgrade`、`userDataRelocation` | **删除** | 划词、截图、旧版迁移均不需要 |

### 3.2 主进程（`src/main`）

| 模块 | 处理 |
|---|---|
| `ai/provider`、`ai/streamManager`、`ai/tools`（框架）、`ai/contextBuild`、`ai/tokens`、`ai/toolApproval`、`ai/messages` | **保留** |
| `ai/mcp` | 保留（以后讯飞/课题5 也可以用 MCP 接入） |
| `features/knowledge`、`features/fileProcessing` | **保留**（RAG 核心） |
| `features/apiGateway` | **保留并改造**：对外只暴露我们的业务接口（讯飞事件、方案、画像） |
| `data/*`（DbService、迁移、Preference、DataApi） | **保留**，新增我们的表 |
| `ai/runtime/claudeCode`、`ai/runtime/pi*`、`packages/agent-runtime-*`、`ai/agents` 的内置 Cherry 助手/医生/客服、`ai/channels`、`ai/voice`（先删，后续语音由讯飞） | 删除（`agents` 视 §3.1 评估结果） |
| `ai/tools` 中的 `PaintingTool`、`ComputerUse`、`AutomationRepl`、`WebSearch`/`WebFetch` | 删除（WebSearch 可选保留，默认关闭） |
| `services/` 下：绘图、翻译、PDF 翻译、截图、划词、托盘（可选）、自动更新、公告、统计 `AnalyticsService`、`cherryCloud`、`CherryInModelSync`、`codeCli`、`deepSeekHarness`、`OpenClaw`、`Hermes`、`Copilot`、`Obsidian`、`nutstore`、`WebDav`、`S3Storage`、`remoteStorage`、`remoteAccess`、`oauth`、`tokenDanceOAuth`、`Vertex`、`Ovms`、`Python`、`externalApp`、`browser`、`webview`、`miniApp` 等 | **删除** |
| `ThemeService`、`MainWindowService`、`FileStorage`、`ExportService`（导出方案用）、`PrintService`（打印方案用）、`NotificationService`、`proxy`、`network` | 保留 |
| 隐私：`AnalyticsService`、错误上报（`errorReporting`）、自动更新、官方公告 | **必须删除或彻底关闭**——儿童数据场景不允许任何外发 |

### 3.3 共享包（`packages/`）

| 包 | 处理 |
|---|---|
| `ui`、`aiCore`、`ai-sdk-provider`、`provider-registry`、`extension-table-plus`、`file-preview` | 保留 |
| `provider-registry` 数据 | 裁剪到：阿里云百炼（dashscope）+ OpenAI 兼容（本地 vLLM/Ollama）+ Ollama/LM Studio |
| `agent-behavior`、`agent-runtime*`、`remote-protocol`、`remote-transport`、`web-search` | 删除（`agent-runtime` 视 §3.1 评估） |

### 3.4 其他

| 项 | 处理 |
|---|---|
| i18n 18 种语言 | 只留 `zh-cn`（主）和 `en-us`（备用，构建依赖） |
| `resources/builtin-agents`（cherry-assistant/doctor/support）、`builtin-mini-apps`、`code-cli-skills`、`skills` | 删除；新增我们的内置智能体配置（系统提示词、工具集） |
| 品牌：`electron-builder.yml`（appId/productName）、`build/icon.*`、托盘图标、DMG 背景、`assets/images/logo.png`、`cherry-text-logo.svg`、窗口标题、关于页、用户数据目录名、协议名 `cherrystudio://` | **全部替换** |
| `docs/website`、`.github` 工作流、发布脚本、`build:cn` 双版本 | 删除或简化 |

---

## 4. 新增功能设计

### 4.1 数据层（drizzle 新表，走现有迁移体系）

| 表 | 用途 |
|---|---|
| `child` | 儿童画像（`profile` JSON + 常用检索列：姓名、昵称、出生日期、班级） |
| `child_profile_history` | 画像变更：字段、旧值、新值、原因、依据事件 |
| `child_interaction` | **只追加**的交互日志：老师消息、观察、反馈、方案、画像更新（带 FTS 全文索引） |
| `child_memory_summary` | 按儿童、按日/周的压缩摘要 |
| `activity_plan` | 活动方案（结构化 JSON + 适龄校验结果） |
| `observation_event` | 观察反馈事件（来源：讯飞 / 老师 / 模拟） |

画像由**吕姗珊提供**：约定 JSON 格式（每人一个文件），在“幼儿档案”页一键导入；字段说明单独成文档。

### 4.2 智能体工具（注册到 `registerBuiltinTools`）

| 工具 | 作用 |
|---|---|
| `child_find` / `child_get` / `child_search` | 按姓名/昵称/ID 找孩子；按月龄、领域水平、特征筛选 |
| `child_update` | 依据观察更新画像（写变更历史） |
| `course_search` | 包装现有 `kb_search`：增加 **月龄、领域、资源类型** 过滤，返回来源 |
| `memory_search` / `memory_timeline` | 按孩子 + 时间 + 关键词回溯原始记录 |
| `observation_log` | 记录老师口述观察 |
| `plan_save` | 保存结构化方案；**服务端校验**：引用资源的适用月龄是否覆盖孩子月龄、是否含“儿童看屏幕”环节，不通过就把警告返回给模型修正 |

### 4.3 上下文与记忆（“分层记忆”）

- 每轮注入：班级名册摘要（30 人一行一个）+ 当前孩子画像 + 最近一份周摘要 + 最近 5 条原始记录；
- 原文全部留在 `child_interaction`，需要时由 `memory_search` 调回；
- 定时（每日）为每个孩子生成摘要（复用现有 jobs 体系）；
- 满足任务书“每人 ≥1 个月记忆、总记录 ≥3000 条”：提供模拟数据生成脚本（30 人 × 30 天）。

### 4.4 课程资源库（RAG）

- 复用 Cherry 知识库流水线（PDF/DOCX/PPT → Markdown → 切块 → `text-embedding-v4` → sqlite-vec + BM25）；
- **新增元数据**：适用月龄起止、五大领域、资源类型（活动/游戏/绘本/儿歌/视频）、语言、来源；导入时可让模型自动打标、人工复核；
- 视频只存元数据摘要；
- 多模态：PDF 页面截图作为可检索附件，命中时把页面图片附给 qwen4-max（支持图像输入）；
- 初始内容：姚佳雨收集的课程包；在其完成前先放一批种子数据（发育里程碑常模 + 自编示例活动，标注“示例，待替换”）。

### 4.5 讯飞接口（预留）

- `POST /v1/observations`（apiGateway）：接收讯飞的“儿童状态文字描述”事件（JSON 格式见需求文档 §6.3）；
- 适配器接口 `ObservationSource`：`iflytek`（待对接）/ `manual`（老师录入）/ `simulated`（模拟器）；
- 事件进入后：写日志 → 智能体评估（完成度/接受度/情绪）→ 更新画像 → 方案页提示“建议调整”。

### 4.6 模型配置

- 默认服务商：阿里云百炼，`qwen4-max`，关闭深度思考以满足首字 ≤5s（可切换）；
- Embedding：`text-embedding-v4`（1024 维）；
- 本地模型：OpenAI 兼容服务商指向 vLLM/Ollama，界面一键切换。

---

## 5. UI 与图标

- **视觉方向**：保留 Cherry 的 shadcn/Tailwind 组件体系（改起来最省力），重定义设计 token：主色改为温和的青绿（托育/成长），辅色暖杏色；圆角略大；中文字体优先（苹方/思源黑体）；
- **图标**：应用图标、托盘图标、DMG 背景全部重画（我用图像生成出 2–3 版供你选，再矢量化）；导航图标统一用 `lucide-react`（Cherry 已在用）里的 `MessageCircleHeart`、`Baby`、`CalendarDays`、`LibraryBig`、`Ear`、`Settings`；
- **新页面**：幼儿档案（列表 + 雷达图展示五大领域）、活动方案（日视图 + 卡片 + 打印样式）、观察反馈（事件流 + 画像前后对比）；
- **聊天页右侧面板**：画像卡 / 本轮检索资源 / 方案预览三个标签页。

---

## 6. 分期计划（每期结束都能编译、启动、演示）

| 期 | 目标 | 主要工作 | 验收 |
|---|---|---|---|
| **P0 环境与基线**（0.5 天） | 原版能跑起来 | 装 Node 24 + pnpm；fork 到项目目录 `tongban/`（保留上游 git 历史，方便以后合并安全修复）；`pnpm install && pnpm dev` | 原版应用在本机启动；配置百炼 Key 能用 qwen4-max 对话 |
| **P1 品牌替换**（1 天） | 改名换图标 | appId/productName/数据目录/协议名/窗口标题/关于页/logo/图标；关闭统计、上报、自动更新、公告 | 启动后看不到 Cherry 品牌；抓包确认无外发请求（除模型 API） |
| **P2 裁剪**（2–3 天） | 删掉 §3 列出的模块 | 按“页面 → 路由 → IPC → 主进程服务 → 包 → 依赖”顺序逐批删，每批跑 `typecheck` + 启动 | `pnpm typecheck` 通过；应用只剩 6 个一级导航；安装包体积明显下降 |
| **P3 领域数据层**（2 天） | 画像/记忆/方案/事件落库 | drizzle 新表 + 迁移；画像导入（姗珊格式）；模拟数据脚本 | 导入 30 个画像、生成 1 个月模拟记录 |
| **P4 智能体与 RAG**（3 天） | 端到端闭环跑通 | §4.2 工具、上下文组装、课程库元数据与过滤检索、适龄校验、内置“师幼互动”智能体 | 需求文档 demo 剧本 1、3、4、5 通过 |
| **P5 新页面与 UI**（3 天） | 幼儿档案/活动方案/观察反馈页 + 新视觉 | 页面、组件、设计 token、图标 | 剧本 2（分组方案）、方案导出打印 |
| **P6 讯飞接口与收尾**（1–2 天） | 对外接口、测试、文档 | apiGateway 业务接口、模拟器、延迟统计、使用说明 | 剧本 6（模型切换）、7（首字延迟实测） |

合计约 **12–15 个工作日**，可赶在 12 月中旬前完成，留出年终汇报前的打磨时间。

开发过程文档放在 `docs/`：`DEVLOG.md`（开发日志）、`TODO.md`（任务清单）、`设计文档.md`、`需求文档.md`；原始材料已归档到 `docs/source/`。

---

## 7. 现有本地代码的处理

上一轮我已开始用 Python 写一个轻量 harness（`app/config.py`、`db.py`、`llm.py`、`textsearch.py`，未完成）。改用 Cherry 底座后：

- **建议删除**这部分 Python 代码，避免两套实现；
- 保留其中的设计（数据表、记忆分层、适龄校验思路），迁移到 TS 实现；
- 数据生成类脚本（画像样例、模拟记录）可以继续用 Python 写在 `scripts/` 下，不进应用本体。

---

## 8. 风险与需要你确认的事项

1. **AGPL-3.0（最重要）**：基于 Cherry 改造的软件属于衍生作品，必须继续以 AGPL-3.0 发布；只要把安装包交给他人（总体单位、托育机构、第三方测试机构、课题5 集成），就要同时提供完整源码，并保留 Cherry 的版权与许可声明。这会影响：软著申请（可以申请，但代码须开源）、与讯飞/课题5 的集成方式（通过网络 API 调用一般不传染对方代码，但对方若把我们的代码并入其产品就会受约束）。**需刘老师确认可以接受开源**，否则应改为“只参考思路、自研”或联系 Cherry 购买商业授权。
2. **形态**：Cherry 是桌面应用（Electron），老师需要在电脑上安装。若最终希望“浏览器打开即用”或部署到服务器给多人用，Cherry 不是好底座（它的远程访问是附属功能）。请确认桌面形态可以接受。
3. **维护成本**：上游迭代极快（同一天有多次提交）、代码 76 万行，裁剪后会与上游分叉，**原则上不再跟随上游升级**，只在必要时手工挑选安全修复。
4. **API Key**：你给的 `LTAI5t…` 是**阿里云 AccessKey ID**，不是百炼 API Key；我已实测调用返回 `401 invalid_api_key`。需要在[百炼控制台 API Key 页面](https://bailian.console.aliyun.com/cn-beijing/model/settings/api-key)创建 `sk-` 开头的 API Key（北京地域）。拿到后只写进本地 `.env`/应用设置，不进 git。另外 AccessKey 属于账号级凭据，不建议在聊天里传播。
5. **qwen4-max 成本**：输入 10 元/百万 Token、输出 30 元/百万 Token，有 100 万 Token 免费额度；模拟数据生成量大时建议用 `qwen3.8-flash` 等便宜模型。
6. **名称与图标**：“童伴”只是占位，请给出正式名称（或让我出几个候选）。
7. **本机环境**：需要安装 Node 24 和 pnpm（约 2–3 GB 依赖），首次构建较慢。

---

## 附：调研中确认的关键事实

- 知识库实现：`src/main/features/knowledge`，每个知识库一个 `index.sqlite`（better-sqlite3 + sqlite-vec），混合向量/BM25 检索，智能体工具 `kb_search / kb_read / kb_tree / kb_manage`，PDF 等重度转换走独立进程（`FileProcessingService`，可接 MinerU/PaddleOCR）。
- 百炼支持：`packages/provider-registry/src/providers/dashscope.ts` 已内置阿里云百炼服务商。
- 百炼 OpenAI 兼容：`POST {base_url}/chat/completions`，支持 `tools`、`parallel_tool_calls`、`stream_options.include_usage`、`enable_thinking`（qwen4-max 默认 `true`）、`response_format: json_schema`；qwen4-max 输入支持文本/图像/视频，上下文 100 万 Token。
- 仓库开发规范（`AGENTS.md`）：要求 Tailwind + `@cherrystudio/ui` 组件、统一 `loggerService`、路径统一走 `application.getPath`；我们改造时沿用，降低出错率。
