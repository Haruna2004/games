// Draws the hub's patch art with each game's own renderer, plus the icons and share image.
// Run: bun run art   (needs Playwright's Chromium)
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import sharp from 'sharp'
import { createServer } from 'vite'

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright')
const pub = new URL('../public/', import.meta.url).pathname
mkdirSync(`${pub}hub`, { recursive: true })

const server = await createServer({ server: { port: 5199 }, logLevel: 'warn' })
await server.listen()
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1, colorScheme: 'light' })
await page.goto('http://localhost:5199/')

const save = async (name, draw) => {
  const url = await page.evaluate(draw)
  const tight = await sharp(Buffer.from(url.split(',')[1], 'base64')).trim().toBuffer()
  await sharp(tight).resize(720).webp({ quality: 80, alphaQuality: 90 }).toFile(`${pub}hub/${name}.webp`)
  console.log('drew', name)
}

await save('whot', async () => {
  const cards = await import('/whot/src/render/cards.ts')
  const { PALETTE } = await import('/whot/src/render/palette.ts')
  const { DECK } = await import('/whot/shared/game.ts')
  await cards.loadCardFont()
  const c = Object.assign(document.createElement('canvas'), { width: 1400, height: 900 })
  const x = c.getContext('2d')
  const id = (shape, n) => DECK.find((d) => d.shape === shape && d.n === n).id
  const w = 262
  const hand = [null, id('star', 7), id('triangle', 14), id('cross', 11), id('circle', 8)]
  hand.forEach((card, i) => {
    const one = Object.assign(document.createElement('canvas'), { width: w, height: w * cards.CARD_RATIO })
    if (card === null) cards.drawCardBack(one.getContext('2d'), w, PALETTE.light)
    else cards.drawCardFace(one.getContext('2d'), card, w, PALETTE.light)
    x.save()
    x.translate(700, 1120)
    x.rotate(((i - 2) * 12.5 * Math.PI) / 180)
    x.shadowColor = 'rgba(30,8,8,.45)'
    x.shadowBlur = 26
    x.shadowOffsetY = 10
    x.drawImage(one, -w / 2, -1000)
    x.restore()
  })
  return c.toDataURL()
})

await save('stitchfour', async () => {
  const { drawPiece } = await import('/stitchfour/src/render/pieces.ts')
  const { PALETTE } = await import('/stitchfour/src/render/palette.ts')
  // the winning belt is sewn in the game; here the pieces speak for themselves
  const pal = PALETTE.light
  const c = Object.assign(document.createElement('canvas'), { width: 960, height: 720 })
  const x = c.getContext('2d')
  const s = 200
  const at = (col, row) => ({ x: 180 + col * s, y: 660 - row * s - 40 + 0 })
  const rows = [[1, 2, 2, 1], [2, 1, 1, 2], [0, 2, 1, 0]]
  const put = (p, col, row) => {
    const q = at(col, row)
    x.save()
    x.translate(q.x - s / 2, q.y - s / 2)
    drawPiece(x, p, pal, s)
    x.restore()
  }
  rows.forEach((r, row) => r.forEach((p, col) => p && put(p, col, row)))
  return c.toDataURL()
})

await save('fabricman', async () => {
  const { makeSprites } = await import('/fabricman/src/render/sprites.ts')
  const c = Object.assign(document.createElement('canvas'), { width: 960, height: 720 })
  const x = c.getContext('2d')
  const sp = makeSprites(150)
  const put = (img, cx, cy, k = 1) => x.drawImage(img, cx - (img.width * k) / 2, cy - (img.height * k) / 2, img.width * k, img.height * k)
  put(sp.moth[0][0], 200, 230)
  put(sp.eyes[3], 200, 230)
  put(sp.moth[1][1], 560, 170, 0.8)
  put(sp.eyes[1], 560, 170, 0.8)
  put(sp.hero[3][2], 290, 520, 1.15)
  put(sp.button, 560, 520, 0.8)
  put(sp.button, 730, 520, 0.8)
  put(sp.moth[2][0], 815, 270, 0.9)
  put(sp.eyes[2], 815, 270, 0.9)
  return c.toDataURL()
})

// icons
const svg = await sharp(`${pub}icon.svg`, { density: 144 }).png().toBuffer()
for (const [name, size] of [['icon-192.png', 192], ['icon-512.png', 512], ['apple-touch-icon.png', 180]])
  await sharp(svg).resize(size, size).png({ compressionLevel: 9, palette: true }).toFile(`${pub}${name}`)

// share image: the real quilt next to the name
await page.reload({ waitUntil: 'networkidle' })
await page.addStyleTag({
  content: `
  body.hub { overflow: hidden !important }
  .page { max-width: none !important; width: 1200px; height: 630px; padding: 44px 48px !important; grid-template-columns: 440px 1fr !important; align-items: center !important; gap: 40px !important }
  .top { grid-column: 1 !important; padding: 0 } .top h1 { font-size: 92px !important; line-height: 1 } .icon-btn, .friends, .is-soon { display: none !important }
  .top h1::after { content: 'Play alone or with friends.'; display: block; margin-top: 26px; font: 500 30px/1.3 var(--font-body); letter-spacing: 0; color: var(--ink-2) }
  .patch { min-height: 214px !important } .patch:first-child { min-height: 306px !important }`,
})
await page.waitForTimeout(400)
await sharp(await page.screenshot()).png({ palette: true, quality: 70, effort: 10 }).toFile(`${pub}og-image.png`)

await browser.close()
await server.close()
process.exit(0)
