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
// pages are served from apps/, so the kit is reached by its place on disk
await page.addInitScript((dir) => (window.KIT = dir), `/@fs${new URL('../kit', import.meta.url).pathname}`)
await page.goto('http://localhost:5199/')

const save = async (name, draw) => {
  const url = await page.evaluate(draw)
  const tight = await sharp(Buffer.from(url.split(',')[1], 'base64')).trim().toBuffer()
  await sharp(tight).resize(720).webp({ quality: 80, alphaQuality: 90 }).toFile(`${pub}hub/${name}.webp`)
  await sharp(tight).resize(420).webp({ quality: 72, alphaQuality: 80 }).toFile(`${pub}hub/${name}-small.webp`) // what most phones get
  console.log('drew', name)
}

// the light linen's shadows alone, as see-through black: lay it over any colour to get dyed cloth
{
  const { data, info } = await sharp(`${pub}textures/linen-light.webp`).removeAlpha().greyscale().raw().toBuffer({ resolveWithObject: true })
  const rgba = Buffer.alloc(info.width * info.height * 4)
  for (let i = 0; i < info.width * info.height; i++) rgba[i * 4 + 3] = 255 - data[i * info.channels]
  await sharp(rgba, { raw: { width: info.width, height: info.height, channels: 4 } }).webp({ alphaQuality: 40 }).toFile(`${pub}textures/weave.webp`)
}

await save('whot', async () => {
  const cards = await import('/whot/src/render/cards.ts')
  const { PALETTE } = await import(`${window.KIT}/render/palette.ts`)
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

await save('chess', async () => {
  const { drawMan } = await import('/chess/src/render/men.ts')
  const { PALETTE } = await import(`${window.KIT}/render/palette.ts`)
  const c = Object.assign(document.createElement('canvas'), { width: 1000, height: 760 })
  const x = c.getContext('2d')
  for (const [piece, left, top, size] of [[-6, 40, 40, 560], [5, 430, 10, 560], [-1, 20, 340, 400], [2, 290, 260, 480], [1, 660, 350, 390]]) {
    const one = Object.assign(document.createElement('canvas'), { width: size, height: size })
    drawMan(one.getContext('2d'), piece, size, PALETTE.light)
    x.shadowColor = 'rgba(30,12,4,.45)'
    x.shadowBlur = 22
    x.shadowOffsetY = 9
    x.drawImage(one, left, top)
  }
  return c.toDataURL()
})

await save('ludo', async () => {
  const { drawPiece } = await import(`${window.KIT}/render/buttons.ts`)
  const { cotton, satin } = await import(`${window.KIT}/render/cloth.ts`)
  const { PALETTE } = await import(`${window.KIT}/render/palette.ts`)
  const pal = PALETTE.light
  const c = Object.assign(document.createElement('canvas'), { width: 1000, height: 760 })
  const x = c.getContext('2d')
  const put = (size, cx, cy, turn, draw) => {
    const one = Object.assign(document.createElement('canvas'), { width: size, height: size })
    draw(one.getContext('2d'), size)
    x.save()
    x.translate(cx, cy)
    x.rotate(turn)
    x.shadowColor = 'rgba(20,14,20,.4)'
    x.shadowBlur = 22
    x.shadowOffsetY = 9
    x.drawImage(one, -size / 2, -size / 2)
    x.restore()
  }
  const button = (tone, cx, cy) => put(310, cx, cy, 0, (g, s) => drawPiece(g, tone, pal, s))
  button(3, 700, 170)
  button(1, 250, 190)
  button(2, 200, 500)
  put(370, 495, 430, -0.2, (g, s) => {
    cotton(g, s, s, pal.felt, pal, 0.05, s * 0.2)
    satin(g, s, s, (p) => [[1, 1], [3, 1], [2, 2], [1, 3], [3, 3]].forEach(([a, b]) => (p.beginPath(), p.arc((a * s) / 4, (b * s) / 4, s * 0.09, 0, 7), p.fill())), pal.seats[0], s * 0.03, pal, 4)
  })
  button(0, 790, 500)
  return c.toDataURL()
})

await save('scribble', async () => {
  await document.fonts.load('700 40px Lora')
  const { cotton, satin } = await import(`${window.KIT}/render/cloth.ts`)
  const { PALETTE } = await import(`${window.KIT}/render/palette.ts`)
  const { LETTERS } = await import('/scribble/shared/game.ts')
  const pal = PALETTE.light
  const c = Object.assign(document.createElement('canvas'), { width: 1100, height: 800 })
  const x = c.getContext('2d')
  const s = 200
  const tile = (l, col, row) => {
    const one = Object.assign(document.createElement('canvas'), { width: s, height: s })
    const g = one.getContext('2d')
    cotton(g, s, s, pal.felt, pal, 0.05, s * 0.12)
    satin(g, s, s, (p) => {
      p.textAlign = 'center'
      p.font = `700 ${s * 0.68}px Lora`
      p.fillText(l, s * 0.47, s * 0.72)
      p.font = `700 ${s * 0.19}px Lora`
      p.fillText(String(LETTERS[l][0]), s * 0.84, s * 0.9)
    }, pal.card, s * 0.026, pal, l.charCodeAt(0))
    x.save()
    x.translate(130 + col * (s + 10), 130 + row * (s + 10))
    x.rotate(((((col * 7 + row * 5) % 5) - 2) * Math.PI) / 180)
    x.shadowColor = 'rgba(40,14,4,.42)'
    x.shadowBlur = 18
    x.shadowOffsetY = 8
    x.drawImage(one, -s / 2, -s / 2)
    x.restore()
  }
  // SEW down, WORD across, sharing the W
  ;[...'SE'].forEach((l, i) => tile(l, 0, i))
  ;[...'WORD'].forEach((l, i) => tile(l, i, 2))
  return c.toDataURL()
})

// buttons and marks, each with its own shadow
await page.evaluate(() => {
  window.sheet = (w, h) => {
    const c = Object.assign(document.createElement('canvas'), { width: w, height: h })
    const x = c.getContext('2d')
    const put = (size, cx, cy, turn, draw) => {
      const one = Object.assign(document.createElement('canvas'), { width: size, height: size })
      draw(one.getContext('2d'), size)
      x.save()
      x.translate(cx, cy)
      x.rotate(turn)
      x.shadowColor = 'rgba(20,14,20,.42)'
      x.shadowBlur = 22
      x.shadowOffsetY = 9
      x.drawImage(one, -size / 2, -size / 2)
      x.restore()
    }
    return { c, x, put }
  }
})

await save('checkers', async () => {
  const { drawMan } = await import('/checkers/src/render/men.ts')
  const { PALETTE } = await import(`${window.KIT}/render/palette.ts`)
  const { c, put } = window.sheet(1000, 760)
  for (const [man, x, y] of [[-1, 230, 190], [1, 720, 180], [1, 240, 560], [-1, 770, 550]]) put(330, x, y, 0, (g, s) => drawMan(g, man, s, PALETTE.light))
  put(470, 495, 380, 0, (g, s) => drawMan(g, 2, s, PALETTE.light))
  return c.toDataURL()
})

await save('tictactoe', async () => {
  const { drawMark } = await import('/tictactoe/src/render/art.ts')
  const { PALETTE } = await import(`${window.KIT}/render/palette.ts`)
  const { drawStitches, rng } = await import(`${window.KIT}/render/thread.ts`)
  const { c, x, put } = window.sheet(1000, 760)
  const pal = PALETTE.light
  // pale enough to stand out on dark cloth
  const seats = [[222, 92, 80], pal.seats[1], pal.seats[2], [132, 168, 212]]
  const lines = []
  for (const k of [0, 1]) for (let i = 0; i < 9; i++) lines.push([140 + (720 * (i + 0.1)) / 9, 255 + k * 250, 140 + (720 * (i + 0.9)) / 9, 255 + k * 250], [375 + k * 250, 20 + (720 * (i + 0.1)) / 9, 375 + k * 250, 20 + (720 * (i + 0.9)) / 9])
  drawStitches(x, lines, { color: [250, 240, 220], width: 20, pal, rand: rng(4) })
  for (const [m, col, row] of [['x', 0, 0], ['o', 1, 0], ['o', 0, 1], ['x', 1, 1], ['x', 2, 2], ['o', 2, 0]]) put(270, 250 + col * 250, 130 + row * 250, 0, (g, s) => drawMark(g, m, s, { ...pal, seats }))
  return c.toDataURL()
})

await save('snakes', async () => {
  const { drawLadder, drawSnake } = await import('/snakes/src/render/board.ts')
  const { drawPiece } = await import(`${window.KIT}/render/buttons.ts`)
  const { PALETTE } = await import(`${window.KIT}/render/palette.ts`)
  const { rng } = await import(`${window.KIT}/render/thread.ts`)
  const { c, x, put } = window.sheet(1000, 760)
  const pal = PALETTE.light
  drawLadder(x, [250, 705], [425, 50], 330, { ...pal, wood: pal.woodLight, woodDark: pal.wood }, rng(3))
  drawSnake(x, [640, 130], [880, 700], 330, pal, 1)
  put(230, 560, 600, 0, (g, s) => drawPiece(g, 1, pal, s))
  return c.toDataURL()
})

// each new game's icon and share image, from the same art
for (const [game, name, line, cloth] of [
  ['chess', 'Chess', 'The old game, embroidered.', '#6f4a37'],
  ['ludo', 'Ludo', 'Race four buttons home.', '#37757a'],
  ['scribble', 'Scribble', 'Build words from letter tiles.', '#b9543a'],
  ['checkers', 'Checkers', 'Jump, and jump again.', '#46617f'],
  ['snakes', 'Snakes and Ladders', 'Pure luck, on a patchwork board.', '#77803c'],
  ['tictactoe', 'Tic-tac-toe', 'Three in a row, embroidered.', '#7b4a70'],
]) {
  await sharp(await sharp(`${pub}${game}/icon.svg`, { density: 144 }).png().toBuffer()).resize(192, 192).png({ palette: true }).toFile(`${pub}${game}/icon-192.png`)
  const share = await browser.newPage({ viewport: { width: 1200, height: 630 }, colorScheme: 'light' })
  await share.goto('http://localhost:5199/')
  await share.evaluate(([game, name, line, cloth]) => {
    document.body.innerHTML = `<div style="position:fixed;inset:0;display:grid;grid-template-columns:1fr 560px;align-items:center;gap:36px;padding:48px" class="linen">
      <div><h1 style="font:700 ${name.length > 12 ? 76 : name.length > 8 ? 88 : 128}px/1 Lora;margin:0">${name}</h1><p style="font:500 32px/1.3 'Inter Variable';color:var(--ink-2);margin:26px 0 0">${line}<br>Play alone or with friends.</p></div>
      <div style="height:500px;border-radius:26px;position:relative;display:grid;place-items:center;background:${cloth} url(/textures/linen-light.webp) 0 0/192px;background-blend-mode:multiply;box-shadow:var(--shadow)"><i style="position:absolute;inset:12px;border:3px dashed rgba(255,246,230,.6);border-radius:17px"></i><img src="/hub/${game}.webp" style="width:470px;max-height:420px;object-fit:contain"></div></div>`
  }, [game, name, line, cloth])
  await share.waitForTimeout(600)
  await sharp(await share.screenshot()).png({ palette: true, quality: 70, effort: 10 }).toFile(`${pub}${game}/og-image.png`)
  await share.close()
}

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
  .patch { min-height: 150px !important } .patch:first-child { min-height: 200px !important } .patch:nth-last-child(-n + 2) { display: none !important } .patch-note { display: none }`,
})
await page.waitForTimeout(400)
await sharp(await page.screenshot()).png({ palette: true, quality: 70, effort: 10 }).toFile(`${pub}og-image.png`)

await browser.close()
await server.close()
process.exit(0)
