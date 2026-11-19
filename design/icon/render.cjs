const path = require('path')
const sharp = require(path.resolve(__dirname, '../../tongban/node_modules/.pnpm/sharp@0.35.3_@types+node@24.10.4/node_modules/sharp'))
const fs = require('fs')
const svg = fs.readFileSync(path.join(__dirname, 'tongban-logo.svg'))
const sizes = [16, 32, 64, 128, 256, 512, 1024]
;(async () => {
  fs.mkdirSync(path.join(__dirname, 'png'), { recursive: true })
  for (const s of sizes) await sharp(svg, { density: 300 }).resize(s, s).png().toFile(path.join(__dirname, 'png', `${s}.png`))
  const iconset = path.join(__dirname, 'tongban.iconset'); fs.mkdirSync(iconset, { recursive: true })
  const map = { 'icon_16x16': 16, 'icon_16x16@2x': 32, 'icon_32x32': 32, 'icon_32x32@2x': 64, 'icon_128x128': 128, 'icon_128x128@2x': 256, 'icon_256x256': 256, 'icon_256x256@2x': 512, 'icon_512x512': 512, 'icon_512x512@2x': 1024 }
  for (const [n, s] of Object.entries(map)) fs.copyFileSync(path.join(__dirname, 'png', `${s}.png`), path.join(iconset, `${n}.png`))
  console.log('ok')
})()
