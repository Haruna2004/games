// Draws the hub's patch art with each game's own renderer, plus the icons and share image.
// Run: bun run art, or bun run art dots ayo for just those   (needs Playwright's Chromium)
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import sharp from 'sharp'
import { createServer } from 'vite'

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright')
const pub = new URL('../public/', import.meta.url).pathname
mkdirSync(`${pub}hub`, { recursive: true })

// LOOK=wood: the same pictures in another material, for the experimental site (scripts/looks.mjs)
const LOOK = process.env.LOOK
if (LOOK) mkdirSync(new URL('../kit/look/art', import.meta.url).pathname, { recursive: true })
const only = process.argv.slice(2)
const wanted = (name) => !only.length || only.includes(name)

const PORT = Number(process.env.PORT ?? 5199)
const server = await createServer({ server: { port: PORT, hmr: false, watch: null }, logLevel: 'warn' })
await server.listen()
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1, colorScheme: 'light' })
// pages are served from apps/, so the kit is reached by its place on disk
await page.addInitScript(([dir, look]) => {
  window.KIT = dir
  window.LOOK = look ? `${look}-light` : 'light'
  if (look) localStorage.setItem('games:look', look)
}, [`/@fs${new URL('../kit', import.meta.url).pathname}`, LOOK])
await page.goto(`http://localhost:${PORT}/`)

const save = async (name, draw) => {
  if (!wanted(name) || (LOOK && name === 'fabricman')) return
  const url = await page.evaluate(draw)
  const tight = await sharp(Buffer.from(url.split(',')[1], 'base64')).trim().toBuffer()
  if (LOOK) return void (await sharp(tight).resize(480).webp({ quality: 74, alphaQuality: 80 }).toFile(new URL(`../kit/look/art/look-${LOOK}-${name}.webp`, import.meta.url).pathname))
  await sharp(tight).resize(720).webp({ quality: 80, alphaQuality: 90 }).toFile(`${pub}hub/${name}.webp`)
  await sharp(tight).resize(420).webp({ quality: 72, alphaQuality: 80 }).toFile(`${pub}hub/${name}-small.webp`) // what most phones get
  console.log('drew', name)
}

// the light linen's shadows alone, as see-through black: lay it over any colour to get dyed cloth
if (!LOOK) {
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
    if (card === null) cards.drawCardBack(one.getContext('2d'), w, PALETTE[window.LOOK])
    else cards.drawCardFace(one.getContext('2d'), card, w, PALETTE[window.LOOK])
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
  const pal = PALETTE[window.LOOK]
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
    drawMan(one.getContext('2d'), piece, size, PALETTE[window.LOOK])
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
  const pal = PALETTE[window.LOOK]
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
  const pal = PALETTE[window.LOOK]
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
  for (const [man, x, y] of [[-1, 230, 190], [1, 720, 180], [1, 240, 560], [-1, 770, 550]]) put(330, x, y, 0, (g, s) => drawMan(g, man, s, PALETTE[window.LOOK]))
  put(470, 495, 380, 0, (g, s) => drawMan(g, 2, s, PALETTE[window.LOOK]))
  return c.toDataURL()
})

await save('tictactoe', async () => {
  const { drawMark } = await import('/tictactoe/src/render/art.ts')
  const { PALETTE } = await import(`${window.KIT}/render/palette.ts`)
  const { drawStitches, rng } = await import(`${window.KIT}/render/thread.ts`)
  const { c, x, put } = window.sheet(1000, 760)
  const pal = PALETTE[window.LOOK]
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
  const pal = PALETTE[window.LOOK]
  drawLadder(x, [250, 705], [425, 50], 330, { ...pal, wood: pal.woodLight, woodDark: pal.wood }, rng(3))
  drawSnake(x, [640, 130], [880, 700], 330, pal, 1)
  put(230, 560, 600, 0, (g, s) => drawPiece(g, 1, pal, s))
  return c.toDataURL()
})

await save('dots', async () => {
  const { drawBox, drawLine } = await import('/dots/src/render/art.ts')
  const { PALETTE } = await import(`${window.KIT}/render/palette.ts`)
  const { c, x, put } = window.sheet(1000, 760)
  const pal = PALETTE[window.LOOK]
  const s = 235
  const [ox, oy] = [148, 30]
  const seats = [[214, 84, 74], pal.seats[1], pal.seats[2], [112, 146, 192]]
  const p = { ...pal, seats }
  for (const [tone, col, row] of [[1, 0, 0], [1, 1, 0], [3, 1, 1], [1, 2, 2], [3, 0, 2]]) put(s, ox + (col + 0.5) * s, oy + (row + 0.5) * s, 0, (g, k) => drawBox(g, tone, k, p))
  const line = (tone, flat, col, row) => put(s, ox + (col + (flat ? 0.5 : 0)) * s, oy + (row + (flat ? 0 : 0.5)) * s, 0, (g, k) => drawLine(g, tone, flat, k, p))
  for (const [t, f, a, b] of [[1, 1, 0, 0], [3, 1, 1, 0], [3, 0, 0, 0], [1, 0, 1, 0], [1, 0, 2, 0], [3, 1, 0, 1], [1, 1, 1, 1], [3, 0, 1, 1], [3, 0, 2, 1], [3, 1, 1, 2], [3, 1, 0, 2], [1, 1, 2, 2], [1, 0, 3, 2], [1, 0, 2, 2], [3, 0, 1, 2], [3, 0, 0, 2], [1, 1, 2, 1]]) line(t, !!f, a, b)
  for (let r = 0; r < 4; r++) for (let q = 0; q < 4; q++) {
    x.fillStyle = '#f7ead0'
    x.shadowColor = 'rgba(20,14,20,.5)'
    x.shadowBlur = 10
    x.beginPath()
    x.arc(ox + q * s, oy + r * s, 21, 0, 7)
    x.fill()
  }
  return c.toDataURL()
})

await save('ayo', async () => {
  const { drawPocket } = await import('/ayo/src/render/art.ts')
  const { drawPiece } = await import(`${window.KIT}/render/buttons.ts`)
  const { PALETTE } = await import(`${window.KIT}/render/palette.ts`)
  const { c, x, put } = window.sheet(1000, 760)
  const pal = PALETTE[window.LOOK]
  ;[[60, 0], [360, 1], [660, 0]].forEach(([left, t], i) => drawPocket(x, { x: left, y: 60, w: 280, h: 620, r: 125 }, pal.seats[t], [126, 146, 160], pal, i + 2))
  for (const [tone, a, b] of [[0, 140, 560], [3, 255, 570], [1, 200, 465], [2, 445, 570], [0, 555, 560], [1, 440, 460], [3, 555, 455], [0, 500, 360], [2, 800, 580]]) put(130, a, b, 0, (g, s) => drawPiece(g, tone, pal, s))
  return c.toDataURL()
})

await save('knowme', async () => {
  const { satin, cotton } = await import(`${window.KIT}/render/cloth.ts`)
  const { drawStitches, rng } = await import(`${window.KIT}/render/thread.ts`)
  const { PALETTE } = await import(`${window.KIT}/render/palette.ts`)
  await document.fonts.load('700 40px Lora')
  const { c, x } = window.sheet(1000, 760)
  const pal = PALETTE[window.LOOK]
  // a speech bubble cut from cotton, sewn down, with one satin mark
  const bubble = (cx, cy, w, h, turn, color, mark, tail) => {
    const one = Object.assign(document.createElement('canvas'), { width: w, height: h + 90 })
    const g = one.getContext('2d')
    cotton(g, w, h, color, pal, 0.06, 70)
    g.fillStyle = `rgb(${color})`
    g.beginPath()
    g.moveTo(tail * w - 60, h - 8)
    g.lineTo(tail * w + 60, h - 8)
    g.lineTo(tail * w + (tail < 0.5 ? -70 : 70), h + 84)
    g.fill()
    const seam = []
    const d = 26
    for (const [ax, ay, bx, by] of [[80, d, w - 80, d], [80, h - d, w - 80, h - d], [d, 80, d, h - 80], [w - d, 80, w - d, h - 80]]) {
      const n = Math.round(Math.hypot(bx - ax, by - ay) / 44)
      for (let k = 0; k < n; k++) seam.push([ax + ((bx - ax) * (k + 0.15)) / n, ay + ((by - ay) * (k + 0.15)) / n, ax + ((bx - ax) * (k + 0.8)) / n, ay + ((by - ay) * (k + 0.8)) / n])
    }
    for (const [px, py, a] of [[80, 80, 2], [w - 80, 80, 3], [w - 80, h - 80, 0], [80, h - 80, 1]]) for (const o of [0.12, 0.6]) seam.push([o, o + 0.32].flatMap((t) => [px + Math.cos((a + t) * Math.PI / 2) * 54, py + Math.sin((a + t) * Math.PI / 2) * 54]))
    drawStitches(g, seam, { color: [255, 246, 230], width: 9, pal, rand: rng(3) })
    satin(g, w, h, (p) => {
      p.textAlign = 'center'
      p.font = `700 ${h * 0.72}px Lora`
      p.fillText(mark, w / 2, h * 0.75)
    }, [255, 246, 230], 11, pal, 4)
    x.save()
    x.translate(cx, cy)
    x.rotate(turn)
    x.shadowColor = 'rgba(20,14,20,.42)'
    x.shadowBlur = 24
    x.shadowOffsetY = 10
    x.drawImage(one, -w / 2, -h / 2)
    x.restore()
  }
  bubble(345, 240, 560, 370, -0.06, [201, 65, 59], '?', 0.28)
  bubble(660, 490, 540, 350, 0.05, [214, 150, 40], '!', 0.72)
  return c.toDataURL()
})

await save('memory', async () => {
  const { drawFace, drawBack } = await import('/memory/src/render/art.ts')
  const { PALETTE } = await import(`${window.KIT}/render/palette.ts`)
  const { c, put } = window.sheet(1000, 760)
  const card = (i, a, b, t) => put(330, a, b, t, (g, s) => (i < 0 ? drawBack(g, s, PALETTE[window.LOOK]) : drawFace(g, i, s, PALETTE[window.LOOK])))
  card(-1, 205, 200, -0.1)
  card(9, 800, 205, 0.08)
  card(3, 505, 190, 0.02)
  card(6, 210, 545, 0.06)
  card(-1, 795, 550, -0.06)
  card(3, 500, 555, -0.04)
  return c.toDataURL()
})

await save('daily', async () => {
  const { drawTile } = await import('/daily/src/render/art.ts')
  const { PALETTE } = await import(`${window.KIT}/render/palette.ts`)
  await document.fonts.load('700 40px Lora')
  const { c, put } = window.sheet(1000, 760)
  const row = (word, marks, y, tilt) => [...word].forEach((l, i) => put(212, 128 + i * 248 * 0.76 + (i % 2 ? 4 : 0), y + (i % 2 ? 9 : 0), tilt + (i - 2) * 0.012, (g, s) => drawTile(g, l, marks[i], s * 0.9, PALETTE[window.LOOK])))
  row('CLOTH', ['miss', 'near', 'right', 'miss', 'miss'], 150, -0.03)
  row('WOVEN', ['right', 'right', 'miss', 'miss', 'miss'], 370, 0.02)
  row('WOOLY', ['right', 'right', 'right', 'right', 'right'], 595, -0.015)
  return c.toDataURL()
})

await save('jigsaw', async () => {
  const { cutEdges, drawPuzzlePiece, PAD } = await import('/jigsaw/src/render/pieces.ts')
  const { c, put } = window.sheet(1000, 760)
  const img = new Image()
  img.src = '/pictures/hills.webp'
  await img.decode()
  const n = 4
  const cuts = cutEdges(n, 11)
  const s = 238
  const box = s * (1 + 2 * PAD)
  const piece = (p, x, y, t) => put(box, x, y, t, (g) => drawPuzzlePiece(g, img, p, n, cuts, s, window.LOOK))
  for (const p of [5, 6, 9, 10]) piece(p, 330 + ((p % n) - 1) * s, 262 + (Math.floor(p / n) - 1) * s, 0)
  piece(7, 850, 300, 0.24)
  piece(14, 760, 625, -0.2)
  return c.toDataURL()
})

await save('solitaire', async () => {
  const { drawFace, drawBack, CARD_RATIO } = await import('/solitaire/src/render/cards.ts')
  const { PALETTE } = await import(`${window.KIT}/render/palette.ts`)
  await document.fonts.load('700 40px Lora')
  const c = Object.assign(document.createElement('canvas'), { width: 1100, height: 900 })
  const x = c.getContext('2d')
  const w = 300
  const card = (what, left, top, turn) => {
    const one = Object.assign(document.createElement('canvas'), { width: w, height: Math.round(w * CARD_RATIO) })
    if (what < 0) drawBack(one.getContext('2d'), w, PALETTE[window.LOOK])
    else drawFace(one.getContext('2d'), what, w, PALETTE[window.LOOK])
    x.save()
    x.translate(left, top)
    x.rotate(turn)
    x.shadowColor = 'rgba(16,20,10,.45)'
    x.shadowBlur = 24
    x.shadowOffsetY = 9
    x.drawImage(one, -w / 2, (-w * CARD_RATIO) / 2)
    x.restore()
  }
  card(-1, 210, 330, -0.12)
  card(12, 530, 260, -0.02)
  card(24, 545, 390, 0.02)
  card(10, 535, 520, -0.015)
  card(13, 890, 380, 0.12)
  return c.toDataURL()
})

await save('colour', async () => {
  const { CELL, cross } = await import('/colour/src/render/art.ts')
  const c = Object.assign(document.createElement('canvas'), { width: 1000, height: 760 })
  const x = c.getContext('2d')
  const tones = { r: [201, 65, 59], g: [226, 166, 47], l: [96, 142, 84], c: [250, 240, 220], d: [150, 40, 52] }
  // a flower, the last corner still to do
  const art = ['....rr..rr....', '...rrrrrrrr...', '...rrdggdrr...', '..rrrggggrrr..', '..rrrggggrrr..', '...rrdggdrr...', '...rrrrrrrr...', '....rrllrr....', '..ll..ll..ll..', '..llllllllll..', '....llllll....']
  const s = 68
  art.forEach((row, r) => [...row].forEach((k, i) => {
    if (k === '.') return
    const [px, py] = [i * s + 24, r * s + 6]
    if (r + i > 17) {
      x.strokeStyle = 'rgba(255,246,230,.75)'
      x.lineWidth = 4
      x.setLineDash([11, 8])
      x.strokeRect(px + 7, py + 7, s - 14, s - 14)
      return
    }
    x.shadowColor = 'rgba(40,10,24,.45)'
    x.shadowBlur = 9
    x.shadowOffsetY = 3
    x.drawImage(cross(tones[k], window.LOOK, (r * 3 + i) % 4), 0, 0, CELL, CELL, px, py, s, s)
    x.shadowColor = 'transparent'
  }))
  return c.toDataURL()
})

await save('untangle', async () => {
  const { drawThreads } = await import('/untangle/src/render/art.ts')
  const { tangled } = await import('/untangle/shared/game.ts')
  const { drawPiece } = await import(`${window.KIT}/render/buttons.ts`)
  const { PALETTE } = await import(`${window.KIT}/render/palette.ts`)
  const { c, x, put } = window.sheet(1000, 760)
  const pins = [[0.14, 0.12], [0.5, 0.1], [0.86, 0.14], [0.14, 0.62], [0.52, 0.64], [0.86, 0.6]]
  const threads = [[0, 1], [0, 3], [3, 4], [1, 5], [2, 4], [2, 5]]
  const S = 1000
  drawThreads(x, pins, threads, tangled(pins, threads), S * 1, { ...PALETTE[window.LOOK], seats: [[226, 84, 72], [226, 166, 47], [132, 180, 140], [112, 146, 192]] }, null)
  pins.forEach(([a, b], i) => put(190, a * S, b * S, 0, (g, s) => drawPiece(g, i % 2 ? 3 : 1, PALETTE[window.LOOK], s)))
  return c.toDataURL()
})

await save('chalk', async () => {
  const { CHALKS, chalkGrain, drawLine } = await import('/chalk/src/render/art.ts')
  const c = Object.assign(document.createElement('canvas'), { width: 1000, height: 760 })
  const x = c.getContext('2d')
  const line = (color, w, ...p) => drawLine(x, { c: color, w, p })
  const arc = (cx, cy, r, a, b, n = 24) => Array.from({ length: n + 1 }, (_, i) => [cx + r * Math.cos(a + ((b - a) * i) / n), cy + r * Math.sin(a + ((b - a) * i) / n)]).flat()
  // a house, a tree, the sun
  line(0, 1, 150, 420, 330, 250, 330, 250, 510, 420)
  line(0, 1, 200, 400, 200, 400, 200, 650, 200, 650, 460, 650, 460, 650, 460, 400)
  line(3, 1, 295, 650, 295, 650, 295, 520, 295, 520, 365, 520, 365, 520, 365, 650)
  line(5, 1, 235, 450, 235, 450, 235, 500, 235, 500, 280, 500, 280, 500, 280, 450, 280, 450, 235, 450)
  line(7, 2, 720, 650, 722, 560, 718, 480)
  line(6, 1, ...arc(720, 380, 118, 0, 6.6, 40))
  line(6, 1, ...arc(690, 370, 60, 0.4, 5, 20))
  line(1, 1, ...arc(870, 140, 58, 0, 6.5, 30))
  for (let i = 0; i < 8; i++) line(1, 1, 870 + 84 * Math.cos(i * 0.785), 140 + 84 * Math.sin(i * 0.785), 870 + 118 * Math.cos(i * 0.785), 140 + 118 * Math.sin(i * 0.785))
  line(6, 1, 60, 670, 200, 656, 400, 676, 600, 658, 800, 676, 950, 660)
  line(0, 1, ...arc(420, 130, 34, 2.6, 6.2), ...arc(480, 110, 44, 3.4, 6.4), ...arc(545, 135, 32, 4.2, 7.2), 480, 168, 390, 160)
  const img = new Image()
  img.src = chalkGrain().slice(4, -1)
  await img.decode()
  x.globalCompositeOperation = 'destination-in'
  x.fillStyle = x.createPattern(img, 'repeat')
  x.fillRect(0, 0, 1000, 760)
  return c.toDataURL()
})

await save('needle', async () => {
  const { drawNeedle, drawPattern, drawSewn } = await import('/needle/src/render/art.ts')
  const { HOLES } = await import('/needle/shared/patterns.ts')
  const { PALETTE } = await import(`${window.KIT}/render/palette.ts`)
  const c = Object.assign(document.createElement('canvas'), { width: 1000, height: 760 })
  const x = c.getContext('2d')
  const pal = { ...PALETTE[window.LOOK], ink: [255, 240, 222], seats: PALETTE[window.LOOK].seats.map(() => [250, 236, 214]) }
  x.translate(60, -10)
  drawPattern(x, 'heart', 800, pal, false)
  drawSewn(x, 'heart', HOLES.heart.slice(0, 17).map(() => null), 800, pal, 0.05)
  drawNeedle(x, 'heart', HOLES.heart[19], HOLES.heart[17], false, 1000 * 0.8, pal)
  return c.toDataURL()
})

if (LOOK) {
  await browser.close()
  await server.close()
  process.exit(0)
}

// each new game's icon and share image, from the same art
for (const [game, name, line, cloth] of [
  ['chess', 'Chess', 'The old game, embroidered.', '#6f4a37'],
  ['ludo', 'Ludo', 'Race four buttons home.', '#37757a'],
  ['scribble', 'Scribble', 'Build words from letter tiles.', '#b9543a'],
  ['checkers', 'Checkers', 'Jump, and jump again.', '#46617f'],
  ['snakes', 'Snakes and Ladders', 'Pure luck, on a patchwork board.', '#77803c'],
  ['tictactoe', 'Tic-tac-toe', 'Three in a row, embroidered.', '#7b4a70'],
  ['dots', 'Dots and Boxes', 'Close a box, keep a patch.', '#a3485a'],
  ['ayo', 'Ayo', 'Sow the seeds, take the most.', '#7d5a34'],
  ['knowme', 'Do You Know Me', 'One answers, the other guesses.', '#3f6f63'],
  ['memory', 'Memory Match', 'Find the pairs, embroidered.', '#585a8c'],
  ['daily', 'Daily Word', 'A new word every day.', '#a86a2c'],
  ['jigsaw', 'Jigsaw', 'Embroidered pictures, in pieces.', '#4d7a8c'],
  ['solitaire', 'Solitaire', 'The classic card game for one.', '#3f6a48'],
  ['colour', 'Colour by Stitch', 'A picture, stitch by stitch.', '#a0587a'],
  ['untangle', 'Untangle', 'Move the buttons until no threads cross.', '#5b6470'],
  ['chalk', 'Chalk', 'One draws, the rest race to guess.', '#4f6258'],
  ['needle', 'Stitch Together', 'Two hands, one needle.', '#b0573f'],
]) {
  if (!wanted(game)) continue
  await sharp(await sharp(`${pub}${game}/icon.svg`, { density: 144 }).png().toBuffer()).resize(192, 192).png({ palette: true }).toFile(`${pub}${game}/icon-192.png`)
  const share = await browser.newPage({ viewport: { width: 1200, height: 630 }, colorScheme: 'light' })
  await share.goto(`http://localhost:${PORT}/`)
  await share.evaluate(([game, name, line, cloth]) => {
    document.body.innerHTML = `<div style="position:fixed;inset:0;display:grid;grid-template-columns:1fr 560px;align-items:center;gap:36px;padding:48px" class="linen">
      <div><h1 style="font:700 ${name.length > 12 ? 76 : name.length > 8 ? 88 : 128}px/1 Lora;margin:0">${name}</h1><p style="font:500 32px/1.3 'Inter Variable';color:var(--ink-2);margin:26px 0 0">${line}<br>${{ knowme: 'For two people.', daily: 'The same one for everyone.', solitaire: 'Pick up where you left off.', colour: 'Come back to it any time.', untangle: 'Every level is harder.', chalk: 'For three to eight friends.', needle: 'For two people.' }[game] ?? 'Play alone or with friends.'}</p></div>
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
  .patch { min-height: 150px !important } .patch:first-child { min-height: 200px !important } .patch:nth-child(n + 9) { display: none !important } .patch-note { display: none }`,
})
await page.waitForTimeout(400)
await sharp(await page.screenshot()).png({ palette: true, quality: 70, effort: 10 }).toFile(`${pub}og-image.png`)

await browser.close()
await server.close()
process.exit(0)
