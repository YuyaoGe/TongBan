#!/bin/zsh
# 启动童伴开发模式（Electron 窗口）。从系统终端运行：./scripts/dev.sh
set -e
cd "$(dirname "$0")/../tongban"
export PATH="$HOME/.local/opt/node24/bin:$PATH"
unset ELECTRON_RUN_AS_NODE
pnpm rebuild:electron >/dev/null
pnpm run build:utility-process >/dev/null
exec node_modules/.bin/dotenv -- npx electron-vite dev "$@"
