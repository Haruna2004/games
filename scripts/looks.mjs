// Draws what the other materials need ahead of time: page textures, and each game's picture for the home page.
// Run: bun run looks, or bun run looks wood for one   (needs Playwright's Chromium)
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import sharp from 'sharp'
import { createServer } from 'vite'

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright')
const kit = new URL('../kit', import.meta.url).pathname
const ALL = ['wood', 'plastic', 'paper', 'metal', 'water']
const picked = process.argv.slice(2).filter((a) => ALL.includes(a))
const looks = picked.length ? picked : ALL
mkdirSync(`${kit}/look/tex`, { recursive: true })

process.env.LAB = '1'
const server = await createServer({ server: { port: 5197 }, logLevel: 'warn' })
await server.listen()
const browser = await chromium.launch()
const page = await browser.newPage()
await page.goto('http://localhost:5197/404.html')
const PAGES = { wood: ['#dcbd8d', '#3e2716'], plastic: ['#d4e4f2', '#26294a'], paper: ['#f3ede1', '#2f3d57'], metal: ['#c4cad0', '#2d3238'], water: ['#93d6e1', '#0c304c'] }
for (const id of looks) {
  for (const [i, shade] of ['light', 'dark', 'over'].entries()) {
    if (id === 'plastic' && shade === 'over') continue // it's smooth
    const url = await page.evaluate(
      async ([kit, id, shade, colour]) => {
        const { grain } = await import(`/@fs${kit}/look/tools.ts`)
        const { PALETTES } = await import(`/@fs${kit}/look/palettes.ts`)
        const pal = PALETTES[`${id}-${shade === 'dark' ? 'dark' : 'light'}`]
        const size = shade === 'over' ? (id === 'wood' || id === 'metal' ? 512 : 256) : id === 'plastic' ? 224 : id === 'paper' ? 512 : id === 'water' ? 840 : 1024
        const c = Object.assign(document.createElement('canvas'), { width: size, height: size })
        const x = c.getContext('2d')
        if (shade !== 'over') (x.fillStyle = colour), x.fillRect(0, 0, size, size)
        const k = { wood: [0.42, 0.52, 0.8], plastic: [0, 0, 1], paper: [0.55, 0.4, 0.8], metal: [0.5, 0.5, 0.9], water: [0.62, 0.34, 0.7] }[id][['light', 'dark', 'over'].indexOf(shade)]
        if (k) x.globalAlpha = k, x.drawImage(grain(id, size, pal.shadeMix, pal.lightMix), 0, 0, size, size), (x.globalAlpha = 1)
        if (id === 'wood' && shade !== 'over') {
          // boards laid side by side
          for (let i = 0; i < 4; i++) {
            const y = (i * size) / 4
            x.fillStyle = `rgba(${[i % 2 ? pal.lightMix : pal.shadeMix]},.05)`
            x.fillRect(0, y, size, size / 4)
            x.fillStyle = `rgba(${pal.shadeMix},.42)`
            x.fillRect(0, y, size, 2.5)
            x.fillStyle = `rgba(${pal.lightMix},${shade === 'dark' ? 0.1 : 0.4})`
            x.fillRect(0, y + 2.5, size, 2)
            const j = ((i * 5 + 2) % 8) * (size / 8)
            x.fillStyle = `rgba(${pal.shadeMix},.36)`
            x.fillRect(j, y, 2.5, size / 4)
          }
        }
        if (id === 'plastic' && shade !== 'over') {
          // a baseplate: rows of studs
          const s = size / 4
          for (let a = 0; a < 4; a++)
            for (let b = 0; b < 4; b++) {
              const [cx, cy, r] = [(a + 0.5) * s, (b + 0.5) * s, s * 0.31]
              const g = x.createLinearGradient(cx - r, cy - r, cx + r, cy + r)
              const d = shade === 'dark'
              g.addColorStop(0, `rgba(255,255,255,${d ? 0.13 : 0.75})`)
              g.addColorStop(0.5, 'rgba(255,255,255,0)')
              g.addColorStop(1, `rgba(${pal.shadeMix},${d ? 0.34 : 0.14})`)
              x.fillStyle = `rgba(${pal.shadeMix},${d ? 0.16 : 0.05})`
              x.beginPath(), x.arc(cx + s * 0.03, cy + s * 0.05, r * 1.06, 0, 7), x.fill()
              x.fillStyle = colour
              x.beginPath(), x.arc(cx, cy, r, 0, 7), x.fill()
              x.fillStyle = g
              x.fill()
            }
        }
        if (id === 'paper' && shade !== 'over') {
          // squared, from a school book
          x.strokeStyle = shade === 'dark' ? 'rgba(200,220,255,.07)' : 'rgba(74,110,170,.13)'
          x.lineWidth = 2
          for (let i = 0; i < 8; i++) x.beginPath(), x.moveTo(0, i * 64 + 1), x.lineTo(size, i * 64 + 1), x.moveTo(i * 64 + 1, 0), x.lineTo(i * 64 + 1, size), x.stroke()
        }
        return c.toDataURL()
      },
      [kit, id, shade, PAGES[id][i]],
    )
    await sharp(Buffer.from(url.split(',')[1], 'base64')).webp({ quality: id === 'paper' ? 78 : 66, alphaQuality: 30 }).toFile(`${kit}/look/tex/${id}-${shade}.webp`)
  }
  console.log('textures', id)
}
await browser.close()
await server.close()

// the home page's pictures, by the same script that draws the fabric ones
const draw = (id) => execFileSync('node', [new URL('./art.mjs', import.meta.url).pathname], { stdio: 'ignore', env: { ...process.env, LOOK: id } })
if (!process.argv.includes('--textures'))
  for (const id of looks) {
    try {
      draw(id)
    } catch {
      draw(id) // the dev server reloads the page the first time it meets a package
    }
    console.log('pictures', id)
  }
process.exit(0)
