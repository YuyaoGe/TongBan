# 童伴 · 师幼互动智能体

面向托育机构老师的桌面智能体。老师用日常语言说出某个孩子或某组孩子的情况，童伴结合**幼儿档案**、**课程资源库**和**历史观察记录**，给出适龄、可执行、可追溯的活动方案；活动结束后接收观察反馈，更新档案并调整下一轮方案。

> 国家重点研发计划 2025YFC3309703 课题三 · 任务二（第一阶段：不训练模型，先把 harness / 智能体与演示链路跑通）。

## 目录

```
docs/            需求、改造计划、开发日志、待办、原始材料（docs/source）
data/            幼儿画像、课程卡片、知识库种子数据、原始交付物
scripts/         数据导入与生成脚本
design/          图标、界面截图
.build-output/   本地打包输出（不进 git）
tongban/         应用源码（基于 Cherry Studio 改造，AGPL-3.0）
```

## 功能概览

- **师幼互动助手**：唯一内置智能体，服务对象是老师；不面向幼儿，不安排幼儿看屏幕。
- **幼儿档案**：30 名虚构儿童（0–72 月龄，跨年龄样本），每人一份档案，含五大领域的情境观察与观察状态、兴趣、支持方式、过敏与照护要求。
- **课程资源库**：活动卡片（领域、适用月龄、步骤话术、观察要点、安全提示）+ 发展里程碑参考。
- **选孩子 + 写需求**：欢迎页可按名字/编号/兴趣搜索、按月龄段筛选；选中孩子后由老师自己写需求（附快捷需求），再发给助手。
- **当前咨询卡片**：会话顶部显示孩子头像、姓名、当前年龄、编号与场景、兴趣、支持方向、过敏提醒，并可一键“记录反馈 / 查看档案”。
- **活动反馈**：文字 + 完成度/接受度/情绪 + 照片和视频，按孩子存档；保存时用视觉模型把照片和视频抽帧转成客观文字描述，写入“幼儿档案”知识库并交给助手调整下一次方案。
- **幼儿资料页**：每个孩子一页，分「概览 / 成长观察 / 活动反馈 / 咨询记录 / 相关资料」五栏：照护提醒、支持方向、最近状态；五大领域观察与摘录；反馈时间线（可打开原图原视频）；提到 TA 的历史咨询（点开回到对话）；按当前月龄匹配的课程活动和原始画像资料。欢迎页、会话顶部卡片、档案列表里点孩子都能进入，资料页上可“就 TA 提问”。
- **分层记忆**：完整会话记录 + 可检索的历史，用于“三周前那次观察”这类回溯。
- **模型可切换**：默认阿里云百炼 `qwen3.8-flash`，可改为其他服务商或本地模型。

## 安装

| 平台 | 文件 | 说明 |
| --- | --- | --- |
| macOS（Apple 芯片） | `TongBan-0.3.0-mac-arm64.dmg`（约 360 MB） | 拖入“应用程序”即可；未签名，首次打开需右键 → 打开 |
| Windows（x64） | `TongBan-0.3.0-win-x64-setup.exe`（约 300 MB） | 安装版（可选择安装目录） |
| Windows（x64） | `TongBan-0.3.0-win-x64-portable.exe`（约 300 MB） | 免安装便携版 |

下载地址：GitHub Releases。Linux 暂不提供。

### 首次启动会自动完成的事

1. 创建“课程资源库”“幼儿档案”两个知识库，并从安装包内的 `Resources/kb` 导入种子数据；
2. 注册百炼模型（`qwen3.8-flash` 默认，另有 `qwen3.7-plus`、`qwen4-max`、`text-embedding-v4`）；
3. 创建唯一的“童伴 · 师幼互动助手”和一个空白会话，跳过欢迎引导；
4. 关闭数据采集、自动更新与所有 Cherry 外部入口。

### API Key（每位用户自己填写）

安装包**不含任何 API Key**。首次启动时，童伴会先弹出“欢迎使用童伴”窗口，请用户填写自己的阿里云百炼 API Key（`sk-` 开头，北京地域）：

- 填写后会先向百炼校验，无效 Key 会直接提示原因；
- 校验通过后只保存在本机：macOS `~/Library/Application Support/童伴/tongban.config.json`，Windows `%APPDATA%\童伴\tongban.config.json`（仅当前用户可读）；
- 之后自动导入课程资源库和幼儿档案；以后可在「设置 → 模型服务 → 阿里云百炼」修改。

打包时 `scripts/packaging/tongban-secret-check.js` 会扫描安装包，发现 `.env`、`tongban.config.json` 或疑似 Key 就中止打包。

## 从源码构建

需要 Node 24、pnpm 12。

```bash
cd tongban
pnpm install
pnpm dev                      # 开发模式

# 打包（用童伴的配置，跳过 Cherry 专用原生件）
pnpm run build
npx electron-builder --config electron-builder.tongban.yml --mac --arm64
npx electron-builder --config electron-builder.tongban.yml --win --x64
```

打包输出在项目根的 `.build-output/`（放在 `tongban/` 外面，避免旧安装包被打进新包）。

## 数据

```bash
python3 scripts/import_children.py   # 由交付的 头像.png + 资料.txt 生成档案、名册与头像
python3 scripts/gen_seed_data.py     # 生成课程活动卡片
```

单个孩子换头像：把图片放到 `data/source/头像覆盖/child_XXX.jpg` 后重新执行导入脚本。

## 许可

应用基于 [Cherry Studio](https://github.com/CherryHQ/cherry-studio) 改造，遵循 **AGPL-3.0**。对外的安装包与修改后的源码需一并按 AGPL-3.0 提供。
