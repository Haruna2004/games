// Builds the static art: linen texture, app icons and the share image.
//   bun scripts/gen-assets.ts
// The linen is plain pixel maths. Icons and the share image are drawn by the game's own
// renderer in a headless browser, so they always match the app.
import { chromium } from 'playwright'
import sharp from 'sharp'
import { createServer } from 'vite'
import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const pub = (f: string) => resolve(root, 'public', f)

// ---------- linen ----------
// Plain weave, 32 threads each way in a 160px tile, so it repeats seamlessly.
// Each thread has its own tone and gentle thick/thin slubs; light falls from the top left.
type Weave = { warp: number[]; weft: number[]; gap: number[] }
function linen(cols: Weave, size = 160, threads = 32) {
  const px = size / threads
  const out = Buffer.alloc(size * size * 3)
  let seed = 1234567
  const rand = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff)
  const warpTone = Array.from({ length: threads }, () => (rand() - 0.5) * 0.09)
  const weftTone = Array.from({ length: threads }, () => (rand() - 0.5) * 0.09)
  // slubs: periodic along the tile so edges meet
  const slub = (i: number, t: number) => {
    const a = (i * 7.31) % (Math.PI * 2)
    return 0.05 * Math.sin((t / size) * Math.PI * 2 * 2 + a) + 0.035 * Math.sin((t / size) * Math.PI * 2 * 5 + a * 3)
  }
  const { warp: warpCol, weft: weftCol, gap: gapCol } = cols
  let sum = [0, 0, 0]
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = Math.floor(x / px)
      const j = Math.floor(y / px)
      const u = (x % px) / px + 0.5 / px
      const v = (y % px) / px + 0.5 / px
      const warpUp = (i + j) % 2 === 0
      // across-thread roundness (0 at the edges) and the dip where it goes under
      const across = warpUp ? u : v
      const along = warpUp ? v : u
      const width = 0.86 + (warpUp ? slub(i, y) : slub(j + 99, x))
      const d = Math.abs(across - 0.5) * 2 // 0 centre .. 1 edge
      const body = d < width ? Math.pow(1 - Math.pow(d / width, 2), 0.45) : 0
      const arch = 0.78 + 0.22 * Math.pow(Math.sin(Math.PI * along), 0.6)
      // light from top-left: brighter on the left/top half of each thread
      const side = (across - 0.5) * (warpUp ? -1 : -1)
      const lightK = 1 + side * 0.16
      const tone = 1 + (warpUp ? warpTone[i] : weftTone[j])
      const base = warpUp ? warpCol : weftCol
      const k = arch * lightK * tone
      const b = Math.min(1, body * 1.25)
      const fibre = (rand() - 0.5) * 6
      for (let c = 0; c < 3; c++) {
        const lit = Math.min(255, base[c] * k * (0.9 + 0.1 * body))
        const v2 = Math.max(0, Math.min(255, gapCol[c] * (1 - b) + lit * b + fibre))
        out[(y * size + x) * 3 + c] = v2
        sum[c] += v2
      }
    }
  }
  sum = sum.map((s) => Math.round(s / (size * size)))
  return { out, mean: sum }
}

const hexOf = (m: number[]) => '#' + m.map((c) => c.toString(16).padStart(2, '0')).join('')
async function weave(file: string, cols: Weave) {
  const { out, mean } = linen(cols)
  await sharp(out, { raw: { width: 160, height: 160, channels: 3 } }).webp({ quality: 86 }).toFile(pub(file))
  console.log(file, 'mean colour', hexOf(mean))
  return hexOf(mean)
}
const hex = await weave('linen.webp', { warp: [248, 243, 229], weft: [254, 251, 241], gap: [200, 190, 170] })
// walnut: deep warm brown for dark mode
await weave('linen-dark.webp', { warp: [84, 64, 50], weft: [94, 72, 56], gap: [30, 21, 15] })

// ---------- icons + share image, drawn in the browser ----------
const server = await createServer({ root, server: { port: 5199 }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch()
const page = await browser.newPage()
await page.goto('http://localhost:5199/scripts/art.html')
await page.waitForFunction(() => (window as unknown as { artReady?: boolean }).artReady === true)

async function render(kind: string, w: number, h: number, file: string) {
  const data = await page.evaluate(([k, ww, hh]) => (window as unknown as { art: (k: string, w: number, h: number) => Promise<string> }).art(k as string, ww as number, hh as number), [kind, w, h])
  const buf = Buffer.from(data.split(',')[1], 'base64')
  const img = sharp(buf)
  if (file.endsWith('.jpg')) await img.jpeg({ quality: 84, mozjpeg: true }).toFile(pub(file))
  else await img.png({ palette: true, quality: 88, effort: 10, compressionLevel: 9 }).toFile(pub(file))
  console.log(file)
}
await render('icon', 512, 512, 'icon-512.png')
await render('icon', 192, 192, 'icon-192.png')
await render('icon', 180, 180, 'apple-touch-icon.png')
await render('maskable', 512, 512, 'icon-maskable-512.png')
await render('og', 1200, 630, 'og-image.jpg')

// simple vector favicon
writeFileSync(
  pub('icon.svg'),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="${hex}"/><path d="M32 32 L54 19 A24 24 0 1 0 54 45 Z" fill="#c9413b" stroke="#8e2c27" stroke-width="2.4" stroke-dasharray="4 2.2" stroke-linejoin="round"/><circle cx="31" cy="20" r="3" fill="#2a221c"/></svg>`,
)
console.log('icon.svg')

await browser.close()
await server.close()
