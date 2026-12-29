// The experimental site: changing what the games are made of.
// Run `bun run build:lab`, `LAB=1 bunx vite preview --port 4174`, then `bun run e2e:lab`. Or BASE=https://…
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const { chromium, devices } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright')
const BASE = process.env.BASE ?? 'http://localhost:4174'
const LOOKS = ['Fabric', 'Wood', 'Plastic', 'Paper', 'Metal', 'Water']
const GAMES = ['whot', 'stitchfour', 'ludo', 'chess', 'scribble', 'checkers', 'snakes', 'tictactoe', 'dots', 'ayo', 'knowme', 'memory', 'daily', 'jigsaw', 'solitaire', 'colour', 'untangle', 'chalk', 'needle']
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] })
const problems = []

async function player({ look, dark = false, still = true } = {}) {
  const ctx = await browser.newContext({ ...devices['iPhone 13'], defaultBrowserType: undefined, colorScheme: dark ? 'dark' : 'light', reducedMotion: still ? 'reduce' : 'no-preference', serviceWorkers: 'block' })
  await ctx.addInitScript((l) => {
    localStorage.getItem('games:profile') ?? localStorage.setItem('games:profile', JSON.stringify({ name: 'Ada' }))
    if (l) localStorage.getItem('games:look') ?? localStorage.setItem('games:look', l)
    // keeps what the page plays
    window.played = []
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...a) {
      window.played.push([this.buffer.length, this.buffer.getChannelData(0).reduce((m, v) => Math.max(m, Math.abs(v)), 0)])
      return start.apply(this, a)
    }
  }, look)
  const page = await ctx.newPage()
  page.setDefaultTimeout(10_000)
  page.on('pageerror', (e) => problems.push(`${look}: ${e.message}`))
  page.on('console', (m) => m.type() === 'error' && problems.push(`${look}: ${m.text()} ${m.location().url}`))
  return page
}
const lookOf = (p) => p.evaluate(() => document.documentElement.dataset.look)

const tests = {
  async 'home page: every material changes the page, its pictures and its name'() {
    const p = await player()
    await p.goto(BASE)
    assert.equal(await lookOf(p), 'fabric')
    const seen = new Set()
    for (const name of LOOKS.slice(1).concat('Fabric')) {
      await p.getByRole('radio', { name }).first().click()
      await p.waitForFunction((l) => document.documentElement.dataset.look === l, name.toLowerCase())
      const [page, title, picture] = await p.evaluate(async () => {
        const img = document.querySelector('.patch img')
        await img.decode()
        return [getComputedStyle(document.body).backgroundImage, document.querySelector('h1').textContent, img.currentSrc]
      })
      seen.add(page + picture)
      assert.match(title, new RegExp(name.slice(0, 4)))
    }
    assert.equal(seen.size, 6)
  },
  async 'the choice follows you into a game, and changes there too'() {
    const p = await player()
    await p.goto(BASE)
    await p.getByRole('radio', { name: 'Metal' }).first().click()
    await p.goto(`${BASE}/tictactoe/`)
    assert.equal(await lookOf(p), 'metal')
    const board = () => p.evaluate(() => [...document.querySelectorAll('canvas')].map((c) => c.toDataURL()).join().length)
    await p.locator('.icon-btn.is-menu').click()
    const before = await board()
    await p.locator('.sheet').getByRole('radio', { name: 'Paper' }).click()
    await p.waitForFunction(() => document.documentElement.dataset.look === 'paper')
    await p.waitForTimeout(500)
    assert.notEqual(await board(), before, 'the board is drawn again')
    await p.goto(BASE)
    assert.equal(await lookOf(p), 'paper')
  },
  async 'its own sounds'() {
    const heard = {}
    for (const look of LOOKS.map((l) => l.toLowerCase())) {
      const p = await player({ look })
      await p.goto(`${BASE}/tictactoe/`)
      await p.locator('.icon-btn.is-menu').click()
      await p.waitForTimeout(900) // sounds are made ahead
      await p.keyboard.press('Escape')
      await p.waitForTimeout(300)
      const b = await p.locator('canvas').first().boundingBox()
      await p.evaluate(() => (window.played.length = 0))
      await p.mouse.click(b.x + b.width / 2, b.y + b.height / 2)
      await p.waitForFunction(() => window.played.length > 0)
      const [length, peak] = (await p.evaluate(() => window.played))[0]
      assert(peak > 0.02 && peak <= 1, `${look} can be heard: ${peak}`)
      heard[look] = length
      await p.context().close()
    }
    assert(new Set(Object.values(heard)).size >= 2, JSON.stringify(heard))
  },
}
for (const look of LOOKS.slice(1).map((l) => l.toLowerCase()))
  for (const dark of [false, true])
    tests[`${look}, ${dark ? 'dark' : 'light'}: every game opens without errors`] = async () => {
      const p = await player({ look, dark })
      for (const g of GAMES) {
        await p.goto(`${BASE}/${g}/`)
        await p.locator('.icon-btn.is-menu').first().waitFor()
        await p.waitForTimeout(250)
        assert.equal(await lookOf(p), look)
      }
    }

const queue = Object.entries(tests).filter(([n]) => !process.argv[2] || n.includes(process.argv[2]))
let bad = 0
const lane = async () => {
  for (let next = queue.shift(); next; next = queue.shift()) {
    const t = Date.now()
    const err = await next[1]().then(() => null, (e) => e)
    if (err) bad++
    console.log(`${err ? '✗' : '✓'} ${next[0]} (${((Date.now() - t) / 1000).toFixed(1)}s)${err ? `\n  ${err.stack.slice(0, 600)}` : ''}`)
  }
}
await Promise.all(Array.from({ length: Number(process.env.LANES ?? 6) }, lane))
for (const p of new Set(problems)) console.log('console error:', p)
await browser.close()
process.exit(bad || problems.length ? 1 : 0)
