// README media: phone screenshots, the hero image and the gameplay GIF.
//   bun scripts/media.ts      (needs ffmpeg for the GIF)
// Drives the real app in a headless phone, using the dev-only `window.game` hook.
import { chromium, devices, type Page } from 'playwright'
import sharp from 'sharp'
import { createServer } from 'vite'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const media = (f: string) => join(root, 'docs/media', f)
mkdirSync(join(root, 'docs/media'), { recursive: true })

const server = await createServer({ root, server: { port: 5191 }, logLevel: 'error' })
await server.listen()
const URL = 'http://localhost:5191/'
const browser = await chromium.launch()
// full-screen like the installed app, with room for the notch and home bar
const phone = { ...devices['iPhone 13'], viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 }

async function open(theme: 'light' | 'dark'): Promise<Page> {
  const ctx = await browser.newContext({ ...phone, colorScheme: theme })
  const page = await ctx.newPage()
  // a returning player: no first-run hints in the shots
  await page.addInitScript(() => {
    const all = ['swipe', 'goal', 'button', 'combo', 'blink', 'bonus', 'tunnel', 'clear', 'extra']
    localStorage.setItem('fabricman:settings', JSON.stringify({ tips: all }))
  })
  await page.goto(URL)
  await page.addStyleTag({ content: '#app{padding-top:58px!important;padding-bottom:30px!important}' })
  await page.waitForTimeout(900)
  return page
}

/** Start a run and steer the hero by position, in the page, so timing is exact. */
async function play(page: Page) {
  await page.tap('#play')
  await page.evaluate(() => {
    const g = (window as any).game
    // route: left to column 5, down, left, up to the button row, left onto the button
    const plan: [(h: any) => boolean, number][] = [
      [(h) => Math.round(h.x) === 6, 2],
      [(h) => Math.round(h.y) === 21, 1],
      [(h) => Math.round(h.x) === 4, 0],
      [(h) => Math.round(h.y) === 21 && Math.round(h.x) === 3, 1],
      [(h) => Math.round(h.x) === 1 && Math.round(h.y) === 20, 0],
      [(h) => Math.round(h.y) === 19, 3],
    ]
    // once the button is eaten, put two timid moths in the hero's way along row 18
    let staged = false
    const stage = () => {
      if (staged || g.frightT <= 0) return
      staged = true
      ;[[1, 4], [2, 8]].forEach(([id, x]) => {
        const m = g.moths[id]
        Object.assign(m, { mode: 'active', fright: true, x, y: 18, px: x, py: 18, dir: 1 })
      })
    }
    let step = 0
    const check = () => {
      if (step < plan.length && plan[step][0](g.hero)) g.steer(plan[step++][1])
      stage()
    }
    ;(window as any).__plan = check
    const loop = () => {
      check()
      requestAnimationFrame(loop)
    }
    loop()
  })
}

const shot = async (page: Page, file: string) => {
  const buf = await page.screenshot({ type: 'jpeg', quality: 88 })
  await sharp(buf).toFile(media(file))
  console.log(file)
  return buf
}

// ---------- screenshots ----------
const light = await open('light')
await shot(light, 'title.jpg')
await play(light)
await light.waitForTimeout(5600)
const lightPlay = await shot(light, 'light.jpg')

const dark = await open('dark')
await play(dark)
await dark.waitForTimeout(5600)
await shot(dark, 'dark.jpg')
await dark.tap('.hud-end')
await dark.waitForTimeout(500)
await shot(dark, 'menu.jpg')

// ---------- gameplay GIF: munch to a button, then snip two moths ----------
// The game is paused and stepped by hand between frames, so the GIF runs at true speed.
const gif = await open('light')
await play(gif)
await gif.waitForTimeout(3300)
await gif.evaluate(() => ((window as any).game.paused = true))
const box = await gif.locator('.board').boundingBox()
const frames = mkdtempSync(join(tmpdir(), 'fm-gif-'))
const FPS = 15
for (let i = 0; i < FPS * 5.6; i++) {
  await gif.evaluate((n) => {
    const g = (window as any).game
    g.paused = false
    for (let k = 0; k < n; k++) {
      g.tick()
      g.drain()
      // let the steering plan see every step
      ;(window as any).__plan?.()
    }
    g.paused = true
  }, 60 / FPS)
  await gif.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  await gif.screenshot({ path: join(frames, `f${String(i).padStart(3, '0')}.png`), clip: box! })
}
execFileSync('ffmpeg', [
  '-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', join(frames, 'f%03d.png'),
  '-vf', `scale=400:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=160:stats_mode=diff[p];[b][p]paletteuse=dither=sierra2_4a`,
  media('play.gif'),
])
rmSync(frames, { recursive: true })
console.log('play.gif')

// ---------- hero: phone on linen with the pitch ----------
const linen = readFileSync(join(root, 'public/linen.webp')).toString('base64')
const screen = lightPlay.toString('base64')
const hero = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage()
await hero.goto(URL) // same origin so the app's fonts are available
await hero.setContent(`<!doctype html><html><head><link rel="stylesheet" href="${URL}src/styles.css"></head>
<body style="margin:0;width:1600px;height:900px;background:#e1ddd0 url(data:image/webp;base64,${linen}) repeat;background-size:160px;overflow:hidden">
<div style="position:absolute;inset:22px;border:2.5px dashed rgba(112,86,60,.55);border-radius:28px"></div>
<div style="position:absolute;left:140px;top:250px;width:640px;font-family:var(--body);color:#2a2723">
  <div style="font-weight:600;letter-spacing:.32em;color:#c9413b;font-size:22px">FABRICMAN</div>
  <div style="font-family:var(--display);font-weight:700;font-size:78px;line-height:1.04;margin:22px 0 30px">A maze chase,<br>embroidered.</div>
  <div style="width:244px;border-top:6px dashed #c9413b;margin-bottom:30px"></div>
  <div style="font-size:30px;color:#4d4842">Free to play in your browser.</div>
</div>
<div style="position:absolute;left:140px;bottom:72px;font:600 24px var(--body);color:#7a746b;letter-spacing:.02em">fabricman.harunafaruk.com</div>
<div style="position:absolute;right:190px;top:64px;width:362px;height:772px;border-radius:58px;background:#1d1a17;padding:13px;box-shadow:0 30px 60px rgba(60,40,20,.35),0 6px 14px rgba(60,40,20,.25)">
  <img src="data:image/jpeg;base64,${screen}" style="width:100%;height:100%;border-radius:46px;object-fit:cover;display:block">
  <div style="position:absolute;top:24px;left:50%;transform:translateX(-50%);width:104px;height:28px;border-radius:15px;background:#1d1a17"></div>
</div>
</body></html>`)
await hero.waitForTimeout(800)
await sharp(await hero.screenshot()).jpeg({ quality: 86, mozjpeg: true }).toFile(media('hero.jpg'))
console.log('hero.jpg')

await browser.close()
await server.close()
