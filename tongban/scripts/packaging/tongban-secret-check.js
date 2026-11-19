/**
 * 童伴打包安全检查（afterPack）：安装包里不允许出现 .env、tongban.config.json 或疑似百炼 API Key。
 * API Key 由用户首次启动时自己填写，只保存在本机用户数据目录。
 */
const fs = require('node:fs')
const path = require('node:path')
const asar = require('@electron/asar')

// 形如百炼 Key：前面不能紧挨字母/连字符（避免 task-xxx、ask-user 这类误报），且必须含数字
const KEY_RE = /(?<![A-Za-z0-9_-])sk-(?=[A-Za-z0-9._-]*\d)[A-Za-z0-9._-]{24,}/
// 本机 .env 里的开发 Key：做精确匹配，最可靠
const LOCAL_KEYS = (() => {
  try {
    const env = fs.readFileSync(path.join(__dirname, '../../.env'), 'utf8')
    return [...env.matchAll(/^[A-Z_]*API_KEY\s*=\s*(\S{12,})\s*$/gm)].map((m) => m[1])
  } catch {
    return []
  }
})()
const hasSecret = (text) => KEY_RE.test(text) || LOCAL_KEYS.some((key) => text.includes(key))
const FORBIDDEN = /(^|\/)(\.env(\..*)?|tongban\.config\.json)$/

function walk(dir, out = []) {
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name)
    const st = fs.lstatSync(p)
    if (st.isDirectory()) walk(p, out)
    else if (st.isFile()) out.push(p)
  }
  return out
}

exports.default = async function secretCheck(context) {
  const problems = []
  for (const file of walk(context.appOutDir)) {
    if (file.endsWith('.asar')) {
      for (const entry of asar.listPackage(file)) {
        const rel = entry.replace(/^[\\/]/, '').replace(/\\/g, '/')
        if (FORBIDDEN.test(rel)) problems.push(`${path.basename(file)}:${rel}`)
        if (/\.(env|json|js|cjs|mjs|txt|md|yml|yaml)$/.test(rel)) {
          try {
            const buf = asar.extractFile(file, rel)
            if (buf && buf.length < 50 * 1024 * 1024 && hasSecret(buf.toString('utf8'))) problems.push(`${path.basename(file)}:${rel}（疑似 API Key）`)
          } catch {
            // 解包目录里的文件 extractFile 会失败，下面按普通文件扫
          }
        }
      }
    } else {
      const rel = path.relative(context.appOutDir, file).replace(/\\/g, '/')
      if (FORBIDDEN.test(rel)) problems.push(rel)
      else if (/\.(env|json|txt|md|yml|yaml)$/.test(rel) && fs.statSync(file).size < 20 * 1024 * 1024) {
        if (hasSecret(fs.readFileSync(file, 'utf8'))) problems.push(`${rel}（疑似 API Key）`)
      }
    }
  }
  if (problems.length) {
    throw new Error(`[童伴] 安装包里发现隐私信息，已中止打包：\n  ${problems.slice(0, 20).join('\n  ')}`)
  }
  console.log('[童伴] 安全检查通过：安装包内无 .env / API Key')
}
