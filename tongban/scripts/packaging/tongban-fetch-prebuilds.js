/**
 * 童伴：在 Mac 上交叉打 Windows 包前，补齐 Windows 版原生预编译包。
 *
 * pnpm 的 supportedArchitectures 只装本机系统（os: current），所以在 Mac 上 node_modules 里只有
 * darwin 版的 sharp / canvas / anydoc / xxhash / sqlite-vec 等；直接打 Windows 包，运行时会报
 * “Failed to load native binding”。这里按 Mac 版同名包的版本号，从 npm 下载对应的 win32 包解压到
 * node_modules/<包名>（不改 lockfile，不重装依赖）。
 *
 * 用法：node scripts/packaging/tongban-fetch-prebuilds.js win32 x64
 */
const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const { keepPackages } = require('./before-pack')

const ROOT = path.join(__dirname, '../..')
const NM = path.join(ROOT, 'node_modules')

/** 由目标包名推出本机已装的“同族”包，用它的版本号（同一父包发布的各平台包版本一致）。 */
function siblingVersion(name) {
  const base = name.replace(/-(win32|windows)-(x64|arm64)(-msvc)?$/, '')
  const candidates = fs.existsSync(path.dirname(path.join(NM, name)))
    ? fs.readdirSync(path.dirname(path.join(NM, name))).map((n) => path.join(path.dirname(name), n).replace(/\\/g, '/'))
    : []
  for (const c of candidates) {
    if (c.startsWith(`${base}-`) && /darwin|linux/.test(c)) {
      try {
        return require(path.join(NM, c, 'package.json')).version
      } catch {
        /* 继续找 */
      }
    }
  }
  return null
}

function fetchPackage(name, version) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-prebuild-'))
  const tgz = execFileSync('npm', ['pack', `${name}@${version}`, '--silent', '--pack-destination', tmp], {
    encoding: 'utf8'
  })
    .trim()
    .split('\n')
    .pop()
  const target = path.join(NM, name)
  fs.rmSync(target, { recursive: true, force: true })
  fs.mkdirSync(target, { recursive: true })
  execFileSync('tar', ['-xzf', path.join(tmp, tgz), '-C', target, '--strip-components=1'])
  fs.rmSync(tmp, { recursive: true, force: true })
}

function main() {
  const [platform = 'win32', arch = 'x64'] = process.argv.slice(2)
  const wanted = keepPackages(platform, arch).filter((p) => !p.includes('musl'))
  // sharp 还依赖同平台的 libvips 包（Windows 版的 libvips 已打在 sharp-win32-x64 里，无单独包）
  let failed = 0
  for (const name of wanted) {
    if (fs.existsSync(path.join(NM, name, 'package.json'))) continue
    const version = siblingVersion(name)
    if (!version) {
      console.error(`[童伴] 找不到 ${name} 的版本（本机没有同族包）`)
      failed++
      continue
    }
    console.log(`[童伴] 补充 ${name}@${version}`)
    try {
      fetchPackage(name, version)
    } catch (error) {
      console.error(`[童伴] 下载 ${name}@${version} 失败：${error.message}`)
      failed++
    }
  }
  if (failed) process.exit(1)
}

main()
