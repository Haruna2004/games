// Embroiders the pictures in kit/pictures/scenes.ts. Run: bun run pictures   (needs Playwright's Chromium)
import { createRequire } from 'node:module'
import { mkdirSync, writeFileSync } from 'node:fs'
import sharp from 'sharp'
import { createServer } from 'vite'

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright')
const root = new URL('../', import.meta.url).pathname
mkdirSync(`${root}public/pictures`, { recursive: true })
const server = await createServer({ server: { port: 5198 }, logLevel: 'warn' })
await server.listen()
const browser = await chromium.launch()
const page = await browser.newPage()
await page.goto('http://localhost:5198/')
const kit = `/@fs${root}kit`
const ids = await page.evaluate(async (kit) => (await import(`${kit}/pictures/scenes.ts`)).SCENE_IDS, kit)
const patterns = {}
for (const id of ids) {
  if (process.argv[2] && id !== process.argv[2]) continue
  const { url, pattern } = await page.evaluate(
    async ([kit, id]) => {
      const { SCENES } = await import(`${kit}/pictures/scenes.ts`)
      const { satin } = await import(`${kit}/render/cloth.ts`)
      const { drawStitches, mix, rng } = await import(`${kit}/render/thread.ts`)
      const { PALETTE } = await import(`${kit}/render/palette.ts`)
      const pal = PALETTE.light
      const scene = SCENES[id]
      const S = 1200
      const k = S / 100
      const canvas = (s) => Object.assign(document.createElement('canvas'), { width: s, height: s })
      const c = canvas(S)
      const x = c.getContext('2d')
      const grow = (d, s) => {
        const p = new Path2D()
        p.addPath(new Path2D(d), new DOMMatrix([s, 0, 0, s, 0, 0]))
        return p
      }
      scene.layers.forEach(([tone, d, line], i) => {
        const colour = scene.colours[tone]
        const path = grow(d, k)
        const fill = (g) => {
          if (!line) return g.fill(path)
          g.lineWidth = line * k
          g.lineCap = g.lineJoin = 'round'
          g.stroke(path)
        }
        satin(x, S, S, fill, colour, i ? 9 : 13, pal, i * 13 + 5)
        if (line || !i) return
        // a running stitch just inside the edge, one for each piece of the shape
        const rand = rng(i + 3)
        const stitches = []
        const parts = d.split(/(?=M)/)
        const shapes = parts.map((q) => new Path2D(q))
        const hid = (q, i) => shapes.some((o, j) => j !== i && x.isPointInPath(o, q.x, q.y))
        x.save()
        x.resetTransform()
        for (const [at, part] of parts.entries()) {
          const el = document.createElementNS('http://www.w3.org/2000/svg', 'path')
          el.setAttribute('d', part)
          const long = el.getTotalLength()
          const n = Math.floor(long / 2.7)
          if (n < 5) continue
          for (let s = 0; s < n; s++) {
            const [a, b] = [el.getPointAtLength(((s + 0.15) / n) * long), el.getPointAtLength(((s + 0.75) / n) * long)]
            if (hid(a, at) || hid(b, at)) continue // under a neighbour
            stitches.push([a.x * k, a.y * k, b.x * k, b.y * k])
          }
        }
        x.restore()
        x.save()
        x.clip(path)
        const dark = colour[0] + colour[1] + colour[2] < 330
        drawStitches(x, stitches, { color: mix(colour, dark ? pal.lightMix : pal.shadeMix, dark ? 0.5 : 0.36), width: 9, pal, rand, shadow: 0.5, light: 0.6 })
        x.restore()
      })
      // the pattern: what colour is under the middle of each square
      const N = 40
      const tones = Object.keys(scene.colours)
      const cells = Array(N * N).fill(0)
      const t = canvas(N * 8)
      const g = t.getContext('2d', { willReadFrequently: true })
      scene.layers.forEach(([tone, d, line]) => {
        g.clearRect(0, 0, N * 8, N * 8)
        const p = grow(d, (N * 8) / 100)
        if (line) {
          g.lineWidth = Math.max(line, 2.5) * ((N * 8) / 100)
          g.lineCap = 'round'
          g.stroke(p)
        } else g.fill(p)
        const px = g.getImageData(0, 0, N * 8, N * 8).data
        for (let cy = 0; cy < N; cy++)
          for (let cx = 0; cx < N; cx++) {
            let on = 0
            for (let v = 0; v < 8; v++) for (let u = 0; u < 8; u++) on += px[((cy * 8 + v) * N * 8 + cx * 8 + u) * 4 + 3] > 127 ? 1 : 0
            if (on >= 30) cells[cy * N + cx] = tones.indexOf(tone)
          }
      })
      return { url: c.toDataURL(), pattern: { tones, cells: cells.map((v) => v.toString(36)).join('') } }
    },
    [kit, id],
  )
  const png = Buffer.from(url.split(',')[1], 'base64')
  await sharp(png).resize(1000).webp({ quality: 78 }).toFile(`${root}public/pictures/${id}.webp`)
  await sharp(png).resize(260).webp({ quality: 72 }).toFile(`${root}public/pictures/${id}-small.webp`)
  patterns[id] = pattern
  console.log('drew', id)
}
if (!process.argv[2]) writeFileSync(`${root}kit/pictures/patterns.json`, `${JSON.stringify(patterns, null, 1)}\n`)
await browser.close()
await server.close()
process.exit(0)
