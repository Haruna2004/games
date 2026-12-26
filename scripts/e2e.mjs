// Plays the real thing in real browsers: friends moving between games, matchmaking, offline.
// Run `bun run build && bun run preview`, then `bun run e2e`. Or: BASE=https://… SHOTS=/some/dir bun run e2e
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const { chromium, devices } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright')
const BASE = process.env.BASE ?? 'http://localhost:4173'
const SHOTS = process.env.SHOTS
const browser = await chromium.launch()
const problems = []
const GAMES = ['whot', 'stitchfour', 'ludo', 'chess', 'patchwords', 'fabricman']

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
  page.on('console', (m) => m.type() === 'error' && !/ERR_INTERNET_DISCONNECTED|WebSocket/.test(m.text()) && !(m.text().includes('ERR_FAILED') && m.location().url.endsWith('words-1.bin')) && problems.push(`${name}: ${m.text()} ${m.location().url}`))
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

// --- the table games ---
const move = async (page, a, b) => {
  for (const q of [a, b]) {
    const box = await page.locator(`[data-sq=${q}]`).boundingBox()
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  }
}
/** The board itself takes moves. (The words "Your turn" linger a moment as they fade.) */
const live = (page) => page.locator('.chess.is-live')
const yours = (page) => page.locator('.status', { hasText: 'Your turn' })
/** Joins two or more people in one group and starts `game` with everyone at the table. */
async function together(game, ...people) {
  const [first, ...rest] = people
  const code = await newGroup(first)
  await Promise.all(rest.map((p) => p.goto(`${BASE}/?room=${code}`)))
  await first.locator('.people li').nth(rest.length).waitFor()
  await first.locator(`[data-game=${game}]`).click()
  await Promise.all(people.map((p) => at(p, game)))
  if (people.length > 2) await Promise.any(people.map((p) => p.getByText(`${people.length} at the table`).waitFor()))
  await Promise.any(people.map((p) => btn(p, 'Start game').click()))
}
/** Rolls and moves once if it's this player's turn. */
async function ludoTurn(page) {
  const die = btn(page, 'Roll the die')
  if (await die.count()) await die.click({ force: true, timeout: 800 }).catch(() => {})
  const can = page.locator('.token.can-move')
  if ((await can.count()) > 1) await can.first().click({ force: true, timeout: 800 }).catch(() => {})
}
/** A word of 2 to 4 letters this rack can make, from the same list the game uses. */
let dictionary
async function rackWord(page) {
  dictionary ??= new Uint32Array(await (await fetch(`${BASE}/patchwords/words-1.bin`)).arrayBuffer())
  const rack = await page.locator('.rack-tile').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')))
  const find = (node, used, word) => {
    for (let i = node; node; i++) {
      const e = dictionary[i]
      const l = String.fromCharCode(65 + (e & 31))
      const k = rack.findIndex((r, j) => r === l && !used.includes(j))
      if (k >= 0) {
        const next = [...used, k]
        if (e & 64 && next.length > 1) return next
        const deeper = next.length < 4 && find(e >>> 7, next, word + l)
        if (deeper) return deeper
      }
      if (e & 32) return null
    }
    return null
  }
  return find(1, [], '')
}

const tests = {
  async 'chess online: play, draw offer, checkmate, wins'() {
    const [a, b] = await Promise.all([player('Mo'), player('Nia', { phone: false, dark: true })])
    await together('chess', a, b)
    const white = await Promise.any([a, b].map((p) => live(p).waitFor().then(() => p)))
    const black = white === a ? b : a
    await move(white, 'e2', 'e4')
    await live(black).waitFor()
    await black.waitForTimeout(400)
    await Promise.all([shot(a, 'chess-online'), shot(b, 'chess-online-desktop-dark')])
    await btn(white, 'Offer draw').click()
    await btn(black, 'Accept draw').waitFor()
    await move(black, 'e7', 'e5') // plays on instead
    await btn(white, 'Offer draw').waitFor()
    for (const [p, x, y] of [[white, 'd1', 'h5'], [black, 'b8', 'c6'], [white, 'f1', 'c4'], [black, 'g8', 'f6'], [white, 'h5', 'f7']]) {
      await live(p).waitFor()
      await move(p, x, y)
    }
    await white.getByRole('heading', { name: 'You win!' }).waitFor()
    await black.getByRole('heading', { name: / wins!/ }).waitFor()
    await white.waitForTimeout(500)
    await Promise.all([shot(a, 'chess-result'), shot(b, 'chess-result-desktop')])
    await btn(white, 'Play again').click()
    await btn(black, 'Play again').click()
    await live(black).waitFor() // the other one gets white
    await btn(black, 'Resign').click()
    await btn(black, 'Sure?').click()
    await black.getByRole('heading', { name: / wins!/ }).waitFor()
    await white.locator('.totals', { hasText: '2' }).waitFor()
  },

  async 'ludo online: three friends, one leaves, the rest play on'() {
    const all = await Promise.all([player('Oba'), player('Pip'), player('Quin', { dark: true })])
    await together('ludo', ...all)
    for (let i = 0; i < 26; i++) {
      await Promise.all(all.map(ludoTurn))
      await all[0].waitForTimeout(250)
    }
    // everyone sees the same board
    const seen = await Promise.all(all.map((p) => p.locator('.token').count()))
    assert.deepEqual(seen, [12, 12, 12])
    await Promise.all(all.map((p, i) => shot(p, `ludo-online-${i}`)))
    await btn(all[2], 'Menu').click()
    await btn(all[2], 'All games', false).click()
    await btn(all[2], 'Leave game').click()
    await Promise.all([0, 1].map((i) => all[i].waitForFunction(() => document.querySelectorAll('.token').length === 8)))
    await Promise.any([0, 1].map((i) => yours(all[i]).waitFor()))
  },

  async 'patchwords online: a real word, a made-up one, hidden racks'() {
    const [a, b] = await Promise.all([player('Rae'), player('Sol')])
    await together('patchwords', a, b)
    const me = await Promise.any([a, b].map((p) => yours(p).waitFor().then(() => p)))
    const them = me === a ? b : a
    await me.waitForTimeout(800)
    await btn(me, 'Swap').click()
    await btn(me, 'Pass turn').waitFor()
    await me.waitForTimeout(400)
    await shot(me, 'patchwords-swap')
    await me.keyboard.press('Escape')
    let word = await rackWord(me)
    let who = me
    if (!word) {
      await btn(me, 'Swap').click()
      await btn(me, 'Pass turn').click()
      await yours(them).waitFor()
      who = them
      word = await rackWord(them)
    }
    // tap a letter, tap a square; the last one is dragged
    for (const [n, k] of word.entries()) {
      const to = await who.locator(`[data-i="${112 + n}"]`).boundingBox()
      if (n < word.length - 1) {
        await who.locator('.rack-tile').nth(k).click()
        await who.locator(`[data-i="${112 + n}"]`).click()
      } else {
        const from = await who.locator('.rack-tile').nth(k).boundingBox()
        await who.mouse.move(from.x + 20, from.y + 20)
        await who.mouse.down()
        await who.mouse.move(to.x, to.y, { steps: 6 })
        await who.mouse.move(to.x + to.width / 2, to.y + to.height / 2)
        await who.mouse.up()
      }
    }
    await who.getByRole('button', { name: /Play · \d+/ }).click()
    const other = who === a ? b : a
    await yours(other).waitFor()
    assert.equal(await other.locator('.cell[role=img]').count(), word.length)
    assert.equal(await who.locator('.rack-tile').count(), 7) // refilled
    await other.waitForTimeout(400)
    await shot(who, 'patchwords-online')
    // floating off on its own: refused, and nothing happens
    await other.locator('.rack-tile').first().click()
    await other.locator('[data-i="0"]').click()
    if (await btn(other, 'A').count() && await other.getByText('Which letter?').count()) await btn(other, 'A').last().click()
    await btn(other, 'Play', false).click()
    await other.locator('.toast').waitFor()
    await shot(other, 'patchwords-refused')
  },

  async 'the computer plays, and pass & play hides racks'() {
    const [c, l, w] = await Promise.all([player('Tau'), player('Uma', { dark: true }), player('Vic')])
    await Promise.all([
      (async () => {
        await c.goto(`${BASE}/chess/`)
        await yours(c).waitFor()
        await c.waitForTimeout(300)
        await move(c, 'd2', 'd4')
        await c.locator('.status', { hasText: "Computer's turn" }).waitFor()
        await yours(c).waitFor()
        await btn(c, 'Take back a move').click()
        await c.locator('[data-sq=d2][aria-label*="white pawn"]').waitFor()
      })(),
      (async () => {
        await l.goto(`${BASE}/ludo/`)
        const their = l.locator('.status', { hasText: "Bobbin's turn" })
        for (let i = 0; i < 40 && !(await their.count()); i++) {
          await ludoTurn(l)
          await l.waitForTimeout(150)
        }
        await yours(l).waitFor({ timeout: 30_000 })
      })(),
      (async () => {
        await w.goto(`${BASE}/patchwords/`)
        await yours(w).waitFor()
        await w.waitForTimeout(1200) // word list
        await btn(w, 'Swap').click()
        await btn(w, 'Pass turn').click()
        await w.waitForFunction(() => document.querySelectorAll('.cell[role=img]').length > 1)
        await yours(w).waitFor()
        await w.waitForTimeout(500)
        await shot(w, 'patchwords-bot')
        await w.locator('.mode-chip').click()
        await w.locator('.choice', { hasText: 'Pass & play' }).click()
        await w.waitForTimeout(300)
        const again = btn(w, 'New game')
        if (await again.count()) await again.click()
        await w.getByText("Tap when you're ready").waitFor()
        assert.equal(await w.locator('.rack-tile').first().isVisible(), false)
        await shot(w, 'patchwords-cover')
        await w.getByText("Tap when you're ready").click()
        await w.locator('.rack-tile').first().waitFor()
      })(),
    ])
  },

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
    await ada.getByText('Everyone moves with you').first().waitFor()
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
    await a.getByText('Only 2 players').first().waitFor()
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
    ['whot', 'stitchfour', 'ludo', 'chess', 'patchwords'].map((game) => [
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
        await Promise.any(pair.map((p) => (game === 'whot' ? p.getByRole('button', { name: /Go to market/ }) : game === 'stitchfour' ? p.locator('.board-input.is-live') : yours(p)).waitFor()))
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
    for (const g of GAMES) {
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
    for (const g of GAMES) {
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
