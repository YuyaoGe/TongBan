/**
 * 童伴打包钩子（替代 Cherry 的 before-pack.js）。
 *
 * Cherry 的钩子会：编译 Apple 语音 helper（Swift）、编译划词面板、下载 mise/bun/uv/rg 等运行时，
 * 并校验 resources/binaries。童伴不需要这些（语音、划词、代码执行都已移除），因此这里只做两件事：
 *   1. 只保留目标平台的预编译原生包，避免把其他系统的 .node 也打进安装包；
 *   2. 把 better-sqlite3 重新编译到目标 Electron 版本/架构。
 *
 * 用于内部分发的未签名安装包；正式对外分发需另行签名与公证。
 */
const { Arch } = require('electron-builder')
const { rebuild } = require('@electron/rebuild')

const { assertPrebuiltPackages, getNativeModuleFilters } = require('./before-pack')

const platformToElectron = {
  mac: 'darwin',
  windows: 'win32',
  linux: 'linux'
}

exports.default = async function tongbanBeforePack(context) {
  const platform = platformToElectron[context.packager.platform.name]
  const arch = context.arch === Arch.arm64 ? 'arm64' : 'x64'
  const electronVersion = context.packager.config.electronVersion

  if (!platform || !electronVersion) {
    throw new Error(`无法确定打包目标：${context.packager.platform.name}-${context.arch}`)
  }

  context.packager.config.files = [
    ...(context.packager.config.files ?? []),
    // 童伴不需要 mise/bun/uv/rg 这些由打包钩子下载的运行时
    '!resources/binaries/**',
    // 本机开发配置（含 API Key 等隐私信息）绝不能进安装包
    '!.env',
    '!.env.*',
    '!**/.env',
    '!**/.env.*',
    '!**/tongban.config.json',
    // 不要把上一次的打包产物打进新包（否则 asar 会翻倍）
    '!dist/**',
    ...getNativeModuleFilters(platform, arch)
  ]

  // 目标平台的原生预编译包必须齐全，缺了就停止打包（v0.6.0 Windows 包曾因此启动即报
  // “Failed to load native binding”）。在 Mac 上打 Windows 包前先运行：
  //   node scripts/packaging/tongban-fetch-prebuilds.js win32 x64
  assertPrebuiltPackages(platform, arch)

  // 只有在目标平台与当前机器一致时才从源码重编；跨平台打包直接用 better-sqlite3 的官方预编译包
  if (platform !== process.platform) {
    console.log(`[童伴] 跨平台打包 ${platform}-${arch}，跳过原生模块重编，使用预编译包`)
    return
  }

  console.log(`[童伴] 为 Electron ${electronVersion} 重编 better-sqlite3（${platform}-${arch}）`)
  await rebuild({
    buildPath: context.packager.projectDir,
    electronVersion,
    platform,
    arch,
    onlyModules: ['better-sqlite3'],
    force: true
  })
}

exports.platformToElectron = platformToElectron
