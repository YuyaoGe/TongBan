# TODO

> 详细说明见 `docs/改造计划_基于CherryStudio.md` §6。状态：`[ ]` 未开始 · `[~]` 进行中 · `[x]` 完成 · `[!]` 阻塞

## 待确认（阻塞开工）
- [x] AGPL-3.0 开源约束：已接受
- [x] 桌面应用（Electron）形态：已接受
- [x] 百炼 API Key：已提供并验证（写在 tongban/.env，不进 git）
- [x] 产品名称：童伴
- [ ] 是否删除已写的 Python harness 草稿（`app/`）

## P0 环境与基线
- [x] 安装 Node 24.18.1、pnpm
- [x] fork Cherry Studio 到 `tongban/`，`pnpm install && pnpm dev` 跑通
- [x] 首次启动自动配置百炼（默认 qwen3.8-flash，可选 qwen4-max），跳过 Cherry 引导页
- [ ] 在应用内实际对话一次、建一个知识库验证 Embedding（待界面验证）

## P1 品牌替换
- [~] appId / productName / 数据目录 / 协议名 / 窗口标题 / 关于页（窗口标题已改；其余待做）
- [x] 应用图标、托盘图标、logo（发芽笑脸，design/icon/）
- [x] DMG 背景、关于页
- [x] macOS / Windows 安装包（v0.1.0，GitHub Releases）
- [ ] 安装包瘦身（当前 1.2G 未压缩）与代码签名
- [ ] 关闭并删除统计、错误上报、自动更新、官方公告

## P2 裁剪
- [ ] 删除页面：绘图、翻译、代码、浏览器、小程序、市场、笔记、启动台、更新说明、定时任务
- [ ] 删除子窗口：快捷助手、划词、截图、旧版迁移、数据目录迁移
- [ ] 删除主进程服务（清单见计划 §3.2）与对应 IPC
- [ ] 删除包：agent-runtime*、remote-*、web-search、agent-behavior（视评估）
- [ ] 模型服务商只留百炼 + OpenAI 兼容 + Ollama/LM Studio
- [ ] i18n 只留 zh-cn / en-us
- [ ] `pnpm typecheck` 通过

## P3 领域数据层
- [ ] 新表：child / child_profile_history / child_interaction / child_memory_summary / activity_plan / observation_event
- [ ] 画像 JSON 格式与字段说明（与吕姗珊对齐）+ 导入功能
- [ ] 模拟数据脚本：30 人 × 30 天交互记录（≥3000 条）

## P4 智能体与 RAG
- [ ] 工具：child_find/get/search/update、course_search、memory_search/timeline、observation_log、plan_save
- [ ] 上下文组装：名册摘要 + 画像 + 周摘要 + 近 5 条记录
- [ ] 课程库元数据（月龄、领域、类型、语言、来源）与过滤检索；种子数据
- [ ] 适龄校验、屏幕禁令校验
- [ ] 每日记忆摘要任务

## P5 新页面与 UI
- [ ] 幼儿档案页（列表、五大领域雷达图、变更历史、记忆时间线）
- [ ] 活动方案页（日视图、卡片、导出打印）
- [ ] 观察反馈页（事件流、画像前后对比）
- [ ] 聊天页右侧面板：画像卡 / 检索资源 / 方案预览
- [x] 设计 token（青绿主色 + 暖杏辅色）、导航图标、欢迎页
- [x] 默认智能体改为“童伴 · 师幼互动助手”，停用 Cherry 内置智能体
- [ ] 设置页裁剪；添加智能体向导去掉 Claude Code 等运行时；英文语言包同步

## P6 讯飞接口与收尾
- [ ] apiGateway：`POST /v1/observations` 等业务接口
- [ ] 观察事件模拟器
- [ ] 首字延迟统计
- [ ] 需求文档 v1.0（按新架构重写）、设计文档、使用说明
- [ ] 按 demo 剧本走查

## 待补充（2026-11-19 记）
- [ ] 课程资源库只覆盖 6–36 月龄，交付数据里有 0–5 月龄与 36–72 月龄，需要补这两段的活动卡。
- [ ] 三张替换头像来自网络，正式对外前确认素材授权，或换成自有插画。
- [ ] 观察反馈页仍为 mock，等讯飞接口。
