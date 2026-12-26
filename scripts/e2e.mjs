// Plays the real thing in real browsers: friends moving between games, matchmaking, offline.
// Run `bun run build && bun run preview`, then `bun run e2e`. Or: BASE=https://… SHOTS=/some/dir bun run e2e
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const { chromium, devices } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright')
const BASE = process.env.BASE ?? 'http://localhost:4173'
const SHOTS = process.env.SHOTS
const browser = await chromium.launch()
const problems = []

async function player(name, { phone = true, dark = false, sw = 'block' } = {}) {
  const ctx = await browser.newContext({
    ...(phone ? devices['iPhone 13'] : { viewport: { width: 1280, height: 860 } }),
    defaultBrowserType: undefined,
    colorScheme: dark ? 'dark' : 'light',
    reducedMotion: 'reduce',
    serviceWorkers: sw,
  })
  if (name)
    await ctx.addInitScript((n) => {
      if (!localStorage.getItem('games:profile')) localStorage.setItem('games:profile', JSON.stringify({ name: n }))
    }, name)
  const page = await ctx.newPage()
  page.setDefaultTimeout(10_000)
  page.on('pageerror', (e) => problems.push(`${name}: ${e.message}`))
  page.on('console', (m) => m.type() === 'error' && !/ERR_INTERNET_DISCONNECTED|WebSocket/.test(m.text()) && problems.push(`${name}: ${m.text()} ${m.location().url}`))
  return page
}
const shot = async (page, name) => {
  const wide = await page.evaluate(() => [...document.querySelectorAll('.toast, .result, .sheet, .page')].filter((e) => e.getBoundingClientRect().right > innerWidth + 1).map((e) => e.className))
  assert.deepEqual(wide, [], `${name}: sticks out sideways`)
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` })
}
const btn = (page, name, exact = true) => page.getByRole('button', { name, exact })
const at = (page, game) => page.waitForURL((u) => u.pathname === `/${game}/`)

async function newGroup(page) {
  await page.goto(BASE)
  await btn(page, 'Start a group').click()
  await page.locator('.people li').first().waitFor()
  return (await page.locator('.room-char').allTextContents()).join('')
}

const drop = async (page, col) => {
  const box = await page.locator('.board-input.is-live').boundingBox()
  await page.mouse.click(box.x + (box.width * (col + 0.5)) / 7, box.y + box.height / 2)
}

const tests = {
  async 'friends move from game to game and wins follow them'() {
    const [ada, ben] = await Promise.all([player('Ada'), player('Ben', { phone: false, dark: true })])
    const code = await newGroup(ada)
    await ben.goto(`${BASE}/?room=${code}`)
    await ada.getByText('Ben').waitFor()
    await shot(ada, 'hub-group')
    await shot(ben, 'hub-group-desktop-dark')

    // one person picks, both go
    await ada.locator('[data-game=whot]').click()
    await Promise.all([at(ada, 'whot'), at(ben, 'whot')])
    await Promise.any([ada, ben].map((p) => btn(p, 'Deal cards').click()))
    await ben.getByRole('button', { name: /Go to market/ }).waitFor()
    await ada.waitForTimeout(1500)
    await shot(ada, 'whot-online')

    // Ben walks out mid-game: Ada wins, and Ben can come back through the hub
    await btn(ben, 'Menu').click()
    await btn(ben, 'All games', false).click()
    await btn(ben, 'Leave game').click()
    await ben.waitForURL((u) => u.pathname === '/')
    await ben.locator('.people li', { hasText: 'Ada' }).getByText('1 win').waitFor()
    await btn(ada, 'Switch game').waitFor()
    await shot(ada, 'whot-result')

    // Ada switches everyone from inside Whot
    await btn(ada, 'Switch game').click()
    await ada.getByText('Everyone moves with you').waitFor()
    await ada.waitForTimeout(400)
    await shot(ada, 'switch-sheet')
    await btn(ada, 'Stitch Four', false).click()
    await Promise.all([at(ada, 'stitchfour'), at(ben, 'stitchfour')])

    // four in a row, whoever starts
    for (let i = 0; i < 7; i++) {
      const mover = await Promise.any([ada, ben].map((p) => p.locator('.board-input.is-live').waitFor().then(() => p)))
      await mover.waitForTimeout(400) // taps are ignored while a piece is falling
      await drop(mover, i % 2)
      await mover.locator('.board-input:not(.is-live)').waitFor()
    }
    await btn(ada, 'Switch game').waitFor()
    await ada.waitForTimeout(600)
    await shot(ada, 'stitch-result')
    await btn(ben, 'Switch game').click()
    await ben.locator('.group-people li').nth(1).waitFor()
    await ben.waitForFunction(() => [...document.querySelectorAll('.group-people strong')].reduce((n, e) => n + parseInt(e.textContent), 0) === 2)
    await shot(ben, 'switch-desktop')

    // and a refresh keeps you in
    await ada.reload()
    await btn(ada, 'Switch game').waitFor()
  },

  async 'three friends: Whot yes, Stitch Four no; late friend can join'() {
    const [a, b, c] = await Promise.all([player('Cy'), player('Di'), player('Ed')])
    const code = await newGroup(a)
    await Promise.all([b.goto(`${BASE}/?room=${code}`), c.goto(`${BASE}/?room=${code}`)])
    await a.locator('.people li').nth(2).waitFor()
    await a.getByText('Only 2 players').waitFor()
    await a.locator('[data-game=stitchfour]').click({ force: true })
    await a.waitForTimeout(500)
    assert.equal(new URL(a.url()).pathname, '/')
    await b.locator('[data-game=whot]').click()
    await Promise.all([a, b, c].map((p) => at(p, 'whot')))
    await Promise.any([a, b, c].map((p) => p.getByText('3 at the table').waitFor()))
    // a fourth opens the group link while they're in the game
    const d = await player('Flo')
    await d.goto(`${BASE}/?room=${code}`)
    await btn(d, 'Join Whot').click()
    await at(d, 'whot')
    await Promise.any([a, b, c].map((p) => p.getByText('4 at the table').waitFor()))
    // leaving the group for good: no way back in by accident
    await btn(d, 'Menu').click()
    await btn(d, 'All games', false).click()
    await d.waitForURL((u) => u.pathname === '/')
    await btn(d, 'Leave group').click()
    await btn(d, 'Start a group').waitFor()
    await d.goto(`${BASE}/whot/`)
    await d.waitForTimeout(1200)
    await btn(a, 'Menu').waitFor()
    assert.equal(await d.getByText('at the table').count(), 0)
  },

  async 'a link straight into a game joins the same group'() {
    const [a, b] = await Promise.all([player('Gus'), player('Hal')])
    const code = await newGroup(a)
    await b.goto(`${BASE}/stitchfour?room=${code}`) // no slash
    await at(b, 'stitchfour')
    await a.getByText('In Stitch Four', { exact: true }).waitFor()
    await btn(a, 'Join Stitch Four').click()
    await Promise.any([a, b].map((p) => p.locator('.board-input.is-live').waitFor()))
  },

  ...Object.fromEntries(
    ['whot', 'stitchfour'].map((game) => [
      `matchmaking: ${game}`,
      async () => {
        const pair = await Promise.all([player('Ivy'), player('Jo')])
        for (const p of pair) {
          await p.goto(`${BASE}/${game}/`)
          await p.locator('.mode-chip').last().click()
          await p.locator('.choice', { hasText: 'Online' }).click()
          await p.locator('.choice.is-feature').click()
        }
        await Promise.all(pair.map((p) => p.waitForFunction((g) => sessionStorage.getItem(`${g}:matched`), game)))
        await Promise.any(pair.map((p) => (game === 'whot' ? p.getByRole('button', { name: /Go to market/ }) : p.locator('.board-input.is-live')).waitFor()))
        // strangers never get a group
        assert.equal(await pair[0].evaluate(() => sessionStorage.getItem('games:group')), null)
      },
    ]),
  ),

  async 'name, theme and links are shared; previews name the invite'() {
    const p = await player(null)
    await p.goto(BASE)
    await p.waitForTimeout(400)
    await shot(p, 'hub')
    await btn(p, 'Your name and settings').click()
    await p.locator('#your-name').fill('Kemi')
    await p.getByRole('radio', { name: 'Dark' }).click()
    await shot(p, 'hub-settings')
    await btn(p, 'Done').click()
    await shot(p, 'hub-dark')
    for (const g of ['whot', 'stitchfour', 'fabricman']) {
      await p.goto(`${BASE}/${g}/`)
      assert.equal(await p.evaluate(() => document.documentElement.dataset.theme), 'dark', g)
      await p.waitForTimeout(900)
      await shot(p, `${g}-dark`)
      if (g !== 'fabricman') await p.getByText('Kemi').first().waitFor()
    }
    await p.getByRole('link', { name: 'All games' }).click()
    await p.waitForURL((u) => u.pathname === '/')
    assert.equal(await p.locator('.patch').first().getAttribute('data-game'), 'whot') // opened by address, so order stays

    const html = await (await fetch(`${BASE}/whot/?room=K7Q2MX`)).text()
    assert(/og:description" content="[^"]*K7Q2MX/.test(html), 'invite preview')
    assert.equal((await fetch(`${BASE}/nope`)).status, 404)
    assert.equal((await fetch(`${BASE}/parties/whot-room/bad`)).status, 404)
  },

  async 'everything opens offline after one visit'() {
    const p = await player('Lu', { sw: 'allow' })
    await p.goto(BASE)
    await p.evaluate(() => navigator.serviceWorker.ready)
    await p.context().setOffline(true)
    for (const g of ['whot', 'stitchfour', 'fabricman']) {
      await p.goto(`${BASE}/${g}/`)
      await p.locator(g === 'fabricman' ? 'canvas' : '.mode-chip').first().waitFor()
    }
    await p.goto(BASE)
    await p.locator('.patch img').first().waitFor()
  },
}

const only = process.argv[2]
const results = await Promise.all(
  Object.entries(tests)
    .filter(([n]) => !only || n.includes(only))
    .map(async ([name, run]) => {
      const t = Date.now()
      const err = await run().then(() => null, (e) => e)
      console.log(`${err ? '✗' : '✓'} ${name} (${((Date.now() - t) / 1000).toFixed(1)}s)${err ? `\n  ${err.stack.slice(0, 700)}` : ''}`)
      return !err
    }),
)
if (SHOTS && results.includes(false)) for (const [i, c] of browser.contexts().entries()) await c.pages()[0]?.screenshot({ path: `${SHOTS}/fail-${i}.png` }).catch(() => {})
for (const p of new Set(problems)) console.log('console error:', p)
await browser.close()
process.exit(results.every(Boolean) && !problems.length ? 0 : 1)
