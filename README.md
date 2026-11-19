# 童伴 · 师幼互动智能体

面向托育机构老师的桌面智能体。老师用日常语言说出某个孩子或某组孩子的情况，童伴结合**幼儿档案**、**课程资源库**和**历史观察记录**，给出适龄、可执行、可追溯的活动方案；活动结束后接收观察反馈，更新档案并调整下一轮方案。

> 国家重点研发计划 2025YFC3309703 课题三 · 任务二（第一阶段：不训练模型，先把 harness / 智能体与演示链路跑通）。

## 目录

```
docs/            需求、改造计划、开发日志、待办、原始材料（docs/source）
data/            幼儿画像、课程卡片、知识库种子数据、原始交付物
scripts/         数据导入与生成脚本
design/          图标、界面截图
releases/        本地构建出的安装包（不进 git）
tongban/         应用源码（基于 Cherry Studio 改造，AGPL-3.0）
```

## 功能概览

- **师幼互动助手**：唯一内置智能体，服务对象是老师；不面向幼儿，不安排幼儿看屏幕。
- **幼儿档案**：30 名虚构儿童（0–72 月龄，跨年龄样本），每人一份档案，含五大领域的情境观察与观察状态、兴趣、支持方式、过敏与照护要求。
- **课程资源库**：活动卡片（领域、适用月龄、步骤话术、观察要点、安全提示）+ 发展里程碑参考。
- **当前咨询卡片**：会话顶部显示孩子头像、姓名、当前年龄、编号与场景、兴趣、支持方向、过敏提醒。
- **分层记忆**：完整会话记录 + 可检索的历史，用于“三周前那次观察”这类回溯。
- **模型可切换**：默认阿里云百炼 `qwen3.8-flash`，可改为其他服务商或本地模型。

## 安装

| 平台 | 文件 | 说明 |
| --- | --- | --- |
| macOS（Apple 芯片） | `releases/童伴-0.1.0-arm64.dmg` | 拖入“应用程序”即可；未签名，首次打开需右键 → 打开 |
| Windows（x64） | `releases/童伴-0.1.0-x64-setup.exe` | 安装版（可选择安装目录） |
| Windows（x64） | `releases/童伴-0.1.0-x64-portable.exe` | 免安装便携版 |
| Linux | 需要在 Linux 环境构建（见下） | AppImage / deb 目标已在配置里，macOS 上无法完整产出 |

### 首次启动会自动完成的事

1. 创建“课程资源库”“幼儿档案”两个知识库，并从安装包内的 `Resources/kb` 导入种子数据；
2. 注册百炼模型（`qwen3.8-flash` 默认，另有 `qwen3.7-plus`、`qwen4-max`、`text-embedding-v4`）；
3. 创建唯一的“童伴 · 师幼互动助手”和一个空白会话，跳过欢迎引导；
4. 关闭数据采集、自动更新与所有 Cherry 外部入口。

### API Key

应用不内置密钥。把百炼 API Key 写入：

- macOS：`~/Library/Application Support/童伴/tongban.config.json`
- Windows：`%APPDATA%\童伴\tongban.config.json`

```json
{ "dashscopeApiKey": "sk-..." }
```

未配置时应用仍可启动，但不会自动接好模型。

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
npx electron-builder --config electron-builder.tongban.yml --linux --x64
```

Linux 目标建议在 Linux 或 CI 上执行（`.github/workflows/build.yml` 已配置三平台）。

## 数据

```bash
python3 scripts/import_children.py   # 由交付的 头像.png + 资料.txt 生成档案、名册与头像
python3 scripts/gen_seed_data.py     # 生成课程活动卡片
```

单个孩子换头像：把图片放到 `data/source/头像覆盖/child_XXX.jpg` 后重新执行导入脚本。

## 许可

应用基于 [Cherry Studio](https://github.com/CherryHQ/cherry-studio) 改造，遵循 **AGPL-3.0**。对外的安装包与修改后的源码需一并按 AGPL-3.0 提供。
