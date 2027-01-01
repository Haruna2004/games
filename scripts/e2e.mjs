// Plays the real thing in real browsers: friends moving between games, matchmaking, offline.
// Run `bun run build && bun run preview`, then `bun run e2e`. Or: BASE=https://… SHOTS=/some/dir bun run e2e
import assert from 'node:assert/strict'
import { AsyncLocalStorage } from 'node:async_hooks'
import { createRequire } from 'node:module'

const { chromium, devices } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright')
const BASE = process.env.BASE ?? 'http://localhost:4173'
const SHOTS = process.env.SHOTS
const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] }) // a pretend microphone that beeps
const problems = []
const opened = new AsyncLocalStorage() // the windows each test opened
const newContext = browser.newContext.bind(browser)
browser.newContext = async (o) => {
  const ctx = await newContext(o)
  opened.getStore()?.push(ctx)
  return ctx
}
const GAMES = ['whot', 'stitchfour', 'ludo', 'chess', 'scribble', 'checkers', 'snakes', 'tictactoe', 'fabricman', 'dots', 'ayo', 'knowme', 'memory', 'daily', 'jigsaw', 'solitaire', 'colour', 'untangle', 'chalk', 'needle']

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
  page.on('console', (m) => m.type() === 'error' && !/ERR_INTERNET_DISCONNECTED|WebSocket/.test(m.text()) && !(m.text().includes('ERR_FAILED') && m.location().url.endsWith('words-1.bin')) && !m.location().url.endsWith('/api/feedback') && !m.location().url.includes('/api/handoff/') && !m.location().url.includes('/api/admin/') && problems.push(`${name}: ${m.text()} ${m.location().url}`))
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
const live = (page) => page.locator('.squares.is-live')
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
  await Promise.any(people.map((p) => p.getByRole('button', { name: /^(Start game|Deal cards)$/ }).click()))
}
/** Rolls and moves once if it's this player's turn. */
async function ludoTurn(page) {
  const die = btn(page, 'Roll the dice')
  if (await die.count()) await die.first().click({ force: true, timeout: 800 }).catch(() => {})
  const can = page.locator('.token.can-move')
  if ((await can.count()) > 1) await can.first().click({ force: true, timeout: 800 }).catch(() => {})
}
/** A word of 2 to 4 letters this rack can make, from the same list the game uses. */
let dictionary
async function rackWord(page) {
  dictionary ??= new Uint32Array(await (await fetch(`${BASE}/scribble/words-1.bin`)).arrayBuffer())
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

  async 'scribble online: a real word, a made-up one, hidden racks'() {
    const [a, b] = await Promise.all([player('Rae'), player('Sol')])
    await together('scribble', a, b)
    const me = await Promise.any([a, b].map((p) => yours(p).waitFor().then(() => p)))
    const them = me === a ? b : a
    await me.waitForTimeout(800)
    await btn(me, 'Swap').click()
    await btn(me, 'Pass turn').waitFor()
    await me.waitForTimeout(400)
    await shot(me, 'scribble-swap')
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
    await shot(who, 'scribble-online')
    // floating off on its own: refused, and nothing happens
    await other.locator('.rack-tile').first().click()
    await other.locator('[data-i="0"]').click()
    if (await btn(other, 'A').count() && await other.getByText('Which letter?').count()) await btn(other, 'A').last().click()
    await btn(other, 'Play', false).click()
    await other.locator('.toast').waitFor()
    await shot(other, 'scribble-refused')
  },

  async 'scribble: tap a square and type, or drag loosely with a finger'() {
    const [a, b] = await Promise.all([player('Tia'), player('Uche', { dark: true })])
    await together('scribble', a, b)
    const at = (i) => a.locator(`[data-i="${i}"]`)
    const mine = () => a.locator('.is-mine').evaluateAll((els) => els.map((e) => Number(e.dataset.i)))
    await a.locator('.rack-tile').nth(6).waitFor()
    const plain = await a.locator('.rack-tile').evaluateAll((els) => els.flatMap((e, i) => (e.ariaLabel === 'Blank' ? [] : [i])))
    const tapLetter = (n) => a.locator('.rack-tile').nth(plain[n]).click()
    // across: letters follow on
    await at(110).click()
    await a.locator('[data-i="110"].is-cursor').waitFor()
    await shot(a, 'scribble-cursor')
    await tapLetter(0)
    await tapLetter(1)
    assert.deepEqual(await mine(), [110, 111])
    await a.locator('[data-i="112"].is-cursor').waitFor()
    // take one back: the mark returns there
    await a.locator('.is-mine[data-i="111"]').click()
    await a.locator('[data-i="111"].is-cursor').waitFor()
    await btn(a, 'Recall').click()
    assert.equal(await a.locator('.is-cursor').count(), 0)
    // down: tap the square twice
    await at(97).click()
    await at(97).click()
    await a.locator('[data-i="97"].is-down').waitFor()
    await tapLetter(0)
    await tapLetter(1)
    assert.deepEqual(await mine(), [97, 112])
    // a finger lets go nearly a square off, over a taken one: it goes to the nearest free square
    const cdp = await a.context().newCDPSession(a)
    const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
    const from = await a.locator('.rack-tile').nth(plain[2]).boundingBox()
    const to = await a.locator('.is-mine[data-i="112"]').boundingBox()
    const [x, y] = [to.x + to.width * 0.85, to.y + to.height / 2 + 46]
    await touch('touchStart', from.x + 20, from.y + 20)
    for (let k = 1; k <= 6; k++) await touch('touchMove', from.x + 20 + ((x - from.x - 20) * k) / 6, from.y + 20 + ((y - from.y - 20) * k) / 6)
    await a.locator('[data-i="113"].is-over').waitFor()
    await shot(a, 'scribble-drag')
    await touch('touchEnd')
    assert.deepEqual(await mine(), [97, 112, 113])
  },

  async 'checkers online: a forced jump, draw offer, resign'() {
    const [a, b] = await Promise.all([player('Wale'), player('Xia', { phone: false, dark: true })])
    await together('checkers', a, b)
    const red = await Promise.any([a, b].map((p) => live(p).waitFor().then(() => p)))
    const gold = red === a ? b : a
    await move(red, 'c3', 'd4')
    await live(gold).waitFor()
    await move(gold, 'f6', 'e5')
    await live(red).waitFor()
    await move(red, 'g3', 'h4') // not allowed: a jump is on
    await red.waitForTimeout(300)
    assert.equal(await red.locator('.mark.is-hint').count(), 1)
    await Promise.all([shot(a, 'checkers-online'), shot(b, 'checkers-online-desktop-dark')])
    await move(red, 'd4', 'f6')
    await live(gold).waitFor()
    await gold.getByLabel('12 red and 11 gold pieces left').waitFor()
    await btn(gold, 'Offer draw').click()
    await btn(red, 'Accept draw').click()
    await red.getByText('Draw agreed').waitFor()
    await Promise.all([a, b].map((p) => btn(p, 'Play again').click()))
    await live(gold).waitFor() // the other one starts
    await btn(red, 'Resign').click()
    await btn(red, 'Sure?').click()
    await gold.getByRole('heading', { name: 'You win!' }).waitFor()
  },

  async 'snakes online: three friends see the same board'() {
    const all = await Promise.all([player('Yaw'), player('Zed'), player('Abi', { dark: true })])
    await together('snakes', ...all)
    for (let i = 0; i < 24; i++) {
      await Promise.all(all.map(async (p) => {
        const die = btn(p, 'Roll the die')
        if (await die.count()) await die.click({ force: true, timeout: 800 }).catch(() => {})
      }))
      await all[0].waitForTimeout(200)
    }
    await all[0].waitForTimeout(1200)
    const spots = await Promise.all(all.map((p) => p.locator('.pawn').evaluateAll((els) => els.map((e) => e.dataset.at).join())))
    assert.equal(spots[0], spots[1])
    assert.equal(spots[1], spots[2])
    assert.notEqual(spots[0], '1,1,1')
    await Promise.all(all.map((p, i) => shot(p, `snakes-online-${i}`)))
  },

  async 'tic-tac-toe online: three in a row'() {
    const [a, b] = await Promise.all([player('Bo'), player('Cleo', { dark: true })])
    await together('tictactoe', a, b)
    const mine = (p) => p.locator('.ttt.is-live')
    const x = await Promise.any([a, b].map((p) => mine(p).waitFor().then(() => p)))
    const o = x === a ? b : a
    for (const [p, i] of [[x, 0], [o, 3], [x, 1], [o, 4], [x, 2]]) {
      await mine(p).waitFor()
      await p.locator(`.ttt [data-i="${i}"]`).click()
    }
    await x.getByRole('heading', { name: 'You win!' }).waitFor()
    await o.locator('.ttt-line').waitFor()
    await x.waitForTimeout(900)
    await Promise.all([shot(x, 'ttt-win'), shot(o, 'ttt-loss')])
  },

  async 'dots and boxes online: three friends fill the cloth and see the same boxes'() {
    const all = await Promise.all([player('Sade'), player('Tomi', { dark: true }), player('Uche')])
    await together('dots', ...all)
    for (let i = 0; i < 200 && !(await all[0].locator('.result').count()); i++) {
      const p = await Promise.any(all.map((x) => x.locator('.dots.is-live').waitFor({ timeout: 4000 }).then(() => x))).catch(() => null)
      if (!p) break
      const gaps = p.locator('.dots-gap:enabled')
      const n = await gaps.count()
      if (n) await gaps.nth((i * 7) % n).evaluate((e) => e.click())
      if (i === 30) await all[0].waitForTimeout(300).then(() => Promise.all(all.map((x, k) => shot(x, `dots-online-${k}`))))
    }
    await Promise.all(all.map((p) => p.locator('.result').waitFor()))
    assert.deepEqual(await Promise.all(all.map((p) => p.locator('.dots-box').count())), [25, 25, 25])
    const totals = await Promise.all(all.map((p) => p.locator('.totals strong').allTextContents()))
    assert.equal(totals[0].reduce((n, t) => n + Number(t), 0), 25)
    assert.deepEqual(totals[0], totals[1])
  },

  async 'ayo online: both see the same board, each from their own side'() {
    const [a, b] = await Promise.all([player('Wale'), player('Yemi', { dark: true })])
    await together('ayo', a, b)
    const open = (p) => p.locator('.ayo-pit.is-open')
    for (let i = 0; i < 8; i++) {
      const p = await Promise.any([a, b].map((x) => open(x).first().waitFor().then(() => x)))
      assert.equal(await p.locator('.ayo-pit.is-far.is-open').count(), 0)
      const was = await p.locator('.ayo-n').allTextContents()
      await open(p).nth(i % (await open(p).count())).click()
      await p.waitForFunction((w) => [...document.querySelectorAll('.ayo-n')].map((e) => e.textContent).join() !== w, was.join())
    }
    await a.waitForTimeout(500)
    const [x, y] = await Promise.all([a, b].map((p) => p.locator('.ayo-pit').evaluateAll((els) => els.sort((m, n) => m.dataset.i - n.dataset.i).map((e) => e.querySelector('.ayo-n').textContent).join())))
    assert.equal(x, y)
    await Promise.all([shot(a, 'ayo-online'), shot(b, 'ayo-online-dark')])
  },

  async 'do you know me online: friends only, and the answer stays secret'() {
    const [a, b] = await Promise.all([player('Zainab'), player('Dayo', { dark: true })])
    const heard = [[], []]
    for (const [k, p] of [a, b].entries()) p.on('websocket', (w) => w.on('framereceived', ({ payload }) => String(payload).includes('"phase"') && heard[k].push(JSON.parse(payload).view)))
    await together('knowme', a, b)
    const can = (p) => p.locator('button.know-option:enabled')
    for (let round = 0; round < 10; round++) {
      const about = await Promise.any([a, b].map((p) => can(p).first().waitFor().then(() => p)))
      const other = about === a ? b : a
      if (round === 0) {
        await about.getByText('Ask me something else (2 left)').click()
        await about.getByText('Ask me something else (1 left)').waitFor()
      }
      await can(about).nth(round % 4).click()
      await can(other).first().waitFor()
      const seen = heard[other === a ? 0 : 1].at(-1)
      assert.deepEqual([seen.phase, seen.said, 'deck' in seen], ['guess', null, false])
      if (round === 0) await other.waitForTimeout(300).then(() => Promise.all([shot(about, 'knowme-waiting'), shot(other, 'knowme-guess')]))
      await can(other).nth(round < 2 ? (round + 1) % 4 : round % 4).click()
      await about.locator('.know-option.is-said').waitFor()
      await about.waitForTimeout(250)
      if (round === 0) await Promise.all([shot(about, 'knowme-wrong'), shot(other, 'knowme-wrong-dark')])
      if (round < 9) await Promise.all([a, b].map((p) => p.locator('.know-next').click()))
      await about.waitForTimeout(250)
    }
    await a.getByText('8 of 10 right between you').waitFor()
    await a.waitForTimeout(400)
    await shot(a, 'knowme-result')
    // no strangers and no computer here
    const c = await player('Lola')
    await c.goto(`${BASE}/knowme/`)
    assert.equal(await c.locator('.choice').count(), 2)
    await c.locator('.choice', { hasText: 'Online' }).click()
    await c.locator('.choice', { hasText: 'Create a room' }).waitFor()
    assert.equal(await c.getByText('Find a player').count(), 0)
  },

  async 'daily word: a wrong word, a share, and the same word after a reload'() {
    const a = await player('Ola')
    await a.addInitScript(() => (navigator.share = (d) => ((window.shared = d.text), Promise.resolve())))
    await a.goto(`${BASE}/daily/`)
    const type = async (w) => {
      for (const l of w) await a.locator(`[data-k=${l}]`).click()
      await a.locator('[data-k="+"]').click()
    }
    await a.locator('.status', { hasText: /^Word \d+$/ }).waitFor()
    await a.waitForLoadState('networkidle')
    await type('XQZJK')
    await a.getByText('Not in the word list').waitFor()
    for (let i = 0; i < 5; i++) await a.locator('[data-k="-"]').click()
    await type('CRANE')
    await a.locator('.daily-cell[data-mark]').nth(4).waitFor()
    await a.reload()
    assert.equal(await a.locator('.daily-cell[data-mark]').count(), 5, 'kept')
    const word = await a.evaluate(() => JSON.parse(localStorage.getItem('daily:game')).word)
    await a.keyboard.type(word.toLowerCase())
    await a.keyboard.press('Enter')
    await btn(a, 'Share').click()
    const text = await a.evaluate(() => window.shared)
    assert(text.startsWith('Daily Word ') && text.includes('/daily/') && !text.includes(word), text)
    assert.equal(await a.evaluate(() => JSON.parse(localStorage.getItem('daily:kept')).streak), 1)
    await shot(a, 'daily')
  },

  async 'solitaire: draw, move, take back, and still there after a reload'() {
    const a = await player('Ola', { phone: false, dark: true })
    await a.goto(`${BASE}/solitaire/`)
    const kept = () => a.evaluate(() => JSON.parse(localStorage.getItem('solitaire:game')))
    await a.locator('.soli-stock').click()
    await a.getByText('1 move', { exact: true }).waitFor()
    await a.getByLabel('Take back a move').click()
    assert.equal((await kept()).waste.length, 0)
    for (let i = 0; i < 60 && !(await kept()).homes.some(Boolean); i++) {
      for (const c of await a.locator('.soli-card[data-from^=p], .soli-card[data-from=w]').all()) await c.press('Enter').catch(() => {})
      await a.locator('.soli-stock').click()
    }
    const before = await kept()
    assert(before.homes.some(Boolean), 'an ace got home')
    await a.reload()
    await a.locator('.soli-card').first().waitFor()
    assert.deepEqual((await kept()).homes, before.homes)
    await shot(a, 'solitaire')
  },

  async 'jigsaw: alone keeps its place, together is one quilt'() {
    const [a, b, c] = await Promise.all([player('Ola'), player('Uche', { dark: true }), player('Zee')])
    const start = (p) => p.locator('[data-pic=cat]').click()
    /** Drags piece `id` to its place. A friend taking a piece shifts the tray, so it may take another go. */
    const place = async (p, id, hold) => {
      const sewn = p.locator(`.is-sewn[data-piece="${id}"]`)
      for (let go = 0; go < 5 && !(await sewn.count()); go++) {
        const el = p.locator(`[data-piece="${id}"]:not(.is-sewn)`)
        await el.scrollIntoViewIfNeeded()
        const [from, cloth] = [await el.boundingBox(), await p.locator('.jig').boundingBox()]
        await p.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
        await p.mouse.down()
        await p.mouse.move(from.x + from.width / 2, from.y - 20, { steps: 3 })
        await p.mouse.move(cloth.x + (((id % 4) + 0.5) * cloth.width) / 4, cloth.y + ((Math.floor(id / 4) + 0.5) * cloth.height) / 4, { steps: 12 })
        await hold?.()
        await p.mouse.up()
        await sewn.waitFor({ timeout: 1500 }).catch(() => {})
      }
      await sewn.waitFor()
    }
    await Promise.all([
      (async () => {
        await c.goto(`${BASE}/jigsaw/`)
        await start(c)
        await place(c, 5)
        await c.reload()
        await c.locator('.is-sewn[data-piece="5"]').waitFor()
        await c.locator('.status', { hasText: '1 of 16' }).waitFor()
        for (let i = 0; i < 16; i++) if (i !== 5) await place(c, i)
        await c.getByRole('heading', { name: 'All sewn in!' }).waitFor()
        await shot(c, 'jigsaw-alone')
        await btn(c, 'New picture').click()
        await c.locator('.chooser').waitFor()
      })(),
      (async () => {
        await together('jigsaw', a, b)
        await start(a)
        await b.locator('.jig').waitFor()
        await place(a, 0, () => b.locator('.jig-who', { hasText: 'Ola' }).waitFor())
        await b.locator('.is-sewn[data-piece="0"]').waitFor()
        // both at once, on different pieces
        await Promise.all([[1, 2, 3, 4, 5, 6, 7].reduce((w, i) => w.then(() => place(a, i)), Promise.resolve()), [8, 9, 10, 11, 12, 13, 14, 15].reduce((w, i) => w.then(() => place(b, i)), Promise.resolve())])
        await Promise.all([a, b].map((p) => p.getByRole('heading', { name: 'All sewn in!' }).waitFor()))
        await Promise.all([shot(a, 'jigsaw-online'), shot(b, 'jigsaw-online-dark')])
      })(),
    ])
  },

  async 'colour by stitch: sew, zoom, put away, pick up again'() {
    const a = await player('Ola')
    await a.goto(`${BASE}/colour/`)
    await a.locator('[data-pic=owl]').click()
    const box = await a.locator('.sew').boundingBox()
    const rub = async () => {
      for (let row = 6; row < box.height + 18; row += 18) {
        const y = Math.min(row, box.height - 3)
        await a.mouse.move(box.x + 3, box.y + y)
        await a.mouse.down()
        await a.mouse.move(box.x + box.width - 3, box.y + y, { steps: 6 })
        await a.mouse.up()
      }
    }
    const percent = async () => Number((await a.getByText(/\d+% sewn/).textContent()).match(/\d+/)[0])
    await rub()
    const one = await percent()
    assert(one > 20, `${one}% after one thread`)
    await btn(a, 'Closer').click()
    await btn(a, 'Find one').click()
    await shot(a, 'colour-close')
    await btn(a, 'Pictures').click()
    await a.locator('[data-pic=owl] small', { hasText: `${one}%` }).waitFor()
    await shot(a, 'colour-choose')
    await a.locator('[data-pic=cat]').click()
    await a.getByText('0% sewn').waitFor()
    await btn(a, 'Pictures').click()
    await a.locator('[data-pic=owl]').click()
    assert.equal(await percent(), one)
    await a.reload()
    await a.getByText(`${one}% sewn`).waitFor()
    for (let i = 0; i < 20 && !(await a.locator('.result').count()); i++) {
      await rub()
      if (await btn(a, 'Find one').isDisabled()) break
    }
    await a.getByRole('heading', { name: 'All sewn!' }).waitFor()
    await shot(a, 'colour-done')
  },

  async 'untangle: solve a level, on to the next, and it is kept'() {
    const a = await player('Ola', { dark: true })
    await a.goto(`${BASE}/untangle/`)
    await a.locator('.status', { hasText: 'Level 1' }).waitFor()
    const box = await a.locator('.knots').boundingBox()
    const drag = async (i, x, y) => {
      const [px, py] = await a.evaluate((k) => JSON.parse(localStorage.getItem('untangle:game')).pins[k], i)
      await a.mouse.move(box.x + px * box.width, box.y + py * box.height)
      await a.mouse.down()
      await a.mouse.move(box.x + x * box.width, box.y + y * box.height, { steps: 4 })
      await a.mouse.up()
      await a.waitForTimeout(50)
    }
    // small enough to try placings until nothing crosses
    const plan = await a.evaluate(() => {
      const { pins, threads } = JSON.parse(localStorage.getItem('untangle:game'))
      const turn = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
      const cut = (p, q, r, s) => turn(p, q, r) * turn(p, q, s) < 0 && turn(r, s, p) * turn(r, s, q) < 0
      const off = (p, u, v) => {
        const d = [v[0] - u[0], v[1] - u[1]]
        const t = Math.min(1, Math.max(0, ((p[0] - u[0]) * d[0] + (p[1] - u[1]) * d[1]) / (d[0] ** 2 + d[1] ** 2)))
        return Math.hypot(p[0] - u[0] - t * d[0], p[1] - u[1] - t * d[1])
      }
      for (;;) {
        const at = pins.map(() => [0.1 + Math.random() * 0.8, 0.1 + Math.random() * 0.8])
        const far = at.every((p, i) => at.every((q, j) => i === j || Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.17))
        if (far && threads.every(([p, q], i) => at.every((o, k) => k === p || k === q || off(o, at[p], at[q]) > 0.05) && threads.every(([r, s], j) => j <= i || [p, q].includes(r) || [p, q].includes(s) || !cut(at[p], at[q], at[r], at[s])))) return at
      }
    })
    for (const [i, [x, y]] of plan.entries()) if (!(await a.locator('.result').count())) await drag(i, x, y)
    await a.getByRole('heading', { name: 'Untangled!' }).waitFor()
    await shot(a, 'untangle-dark')
    await btn(a, 'Next level').click()
    await a.locator('.status', { hasText: 'Level 2' }).waitFor()
    await a.reload()
    await a.locator('.status', { hasText: 'Level 2' }).waitFor()
  },

  async 'chalk: three friends draw, guess and score'() {
    const all = await Promise.all([player('Ola'), player('Uche', { dark: true }), player('Zee', { phone: false })])
    await together('chalk', ...all)
    const drawer = await Promise.any(all.map((p) => p.getByText('Pick one to draw').waitFor().then(() => p)))
    const [one, two] = all.filter((p) => p !== drawer)
    await one.getByText('is picking a word').waitFor()
    await shot(drawer, 'chalk-pick')
    await drawer.locator('.chalk-pick .btn').first().click()
    const word = (await drawer.locator('.status', { hasText: 'Draw: ' }).last().textContent()).match(/Draw: (.*)/)[1]
    const cloth = await drawer.locator('.chalk').boundingBox()
    const line = async (...pts) => {
      await drawer.mouse.move(cloth.x + pts[0][0] * cloth.width, cloth.y + pts[0][1] * cloth.height)
      await drawer.mouse.down()
      for (const [x, y] of pts.slice(1)) await drawer.mouse.move(cloth.x + x * cloth.width, cloth.y + y * cloth.height, { steps: 8 })
      await drawer.mouse.up()
    }
    const inked = (p) => p.locator('.chalk > canvas').evaluate((c) => c.getContext('2d').getImageData(0, 0, 1000, 1000).data.reduce((n, v, i) => n + (i % 4 === 3 && v > 128 ? 1 : 0), 0))
    await line([0.2, 0.5], [0.5, 0.25], [0.8, 0.5])
    await drawer.getByRole('radio', { name: 'Red' }).click()
    await line([0.28, 0.45], [0.28, 0.8], [0.72, 0.8], [0.72, 0.45])
    await drawer.getByRole('radio', { name: 'Yellow' }).click()
    await line([0.1, 0.1], [0.3, 0.12])
    await one.waitForTimeout(400)
    const three = await inked(drawer)
    assert(three > 15_000, `only ${three} dots of chalk`)
    // everyone's cloth looks the same
    for (const p of [one, two]) assert(Math.abs((await inked(p)) - three) < three * 0.06, 'a friend sees something else')
    await btn(drawer, 'Undo').click()
    await one.waitForTimeout(300)
    assert((await inked(one)) < three - 2000, 'undo did not reach the others')
    const guess = async (p, w) => {
      for (const c of w.replace(/ /g, '').toUpperCase()) await p.locator(`.key[data-k=${c}]`).click()
      await btn(p, 'Guess').click()
    }
    await guess(one, word.replace(/[a-z]/g, 'q'))
    await two.locator('.bubble', { hasText: 'qqq' }).waitFor()
    assert(!(await one.content()).includes(`>${word}<`))
    await Promise.all([shot(drawer, 'chalk-draw'), shot(one, 'chalk-guess'), shot(two, 'chalk-guess-desktop')])
    await guess(two, word)
    await two.locator('.chalk-got', { hasText: '+10' }).waitFor()
    await shot(two, 'chalk-got')
    await guess(one, word)
    await Promise.all(all.map((p) => p.locator('.chalk-shown', { hasText: word }).waitFor()))
    await shot(one, 'chalk-shown')
    // the next one draws, on a clean cloth
    const second = await Promise.any([one, two].map((p) => p.getByText('Pick one to draw').waitFor().then(() => p)))
    assert.equal(await inked(second), 0)
    // the others go: whoever is left has won
    for (const p of [drawer, second]) {
      await btn(p, 'Menu').click()
      await btn(p, 'All games', false).click()
      await btn(p, 'Leave game').click()
    }
    const left = [one, two].find((p) => p !== second)
    await left.getByRole('heading', { name: 'You win!' }).waitFor()
    await shot(left, 'chalk-result')
  },

  async 'stitch together: one phone, then two'() {
    const [a, b, c] = await Promise.all([player('Ola'), player('Uche', { dark: true }), player('Zee')])
    // the stairs only ever go one way at a time, so one mouse can do it
    const nudge = async (p, axis, units) => {
      const r = await p.locator(`.pad[data-axis=${axis}]`).boundingBox()
      const [x, y] = [r.x + r.width / 2, r.y + r.height / 2]
      const d = units / 2.4
      await p.mouse.move(x, y)
      await p.mouse.down()
      await p.mouse.move(x + (axis === 'x' ? d : 0), y + (axis === 'y' ? d : 0), { steps: 6 })
      await p.mouse.up()
      await p.waitForTimeout(110)
    }
    const stairs = [['y', -180], ['x', 180], ['y', -180], ['x', 180], ['y', -180], ['x', 180], ['y', -160], ['x', 180]]
    const climb = async (who) => {
      for (const [axis, by] of stairs) for (let i = 0; i < 2; i++) await nudge(who[axis], axis, by / 2)
    }
    await Promise.all([
      (async () => {
        await c.goto(`${BASE}/needle/`)
        await c.locator('.choice', { hasText: 'One phone' }).click()
        await c.locator('[data-pattern=stairs]').click()
        await nudge(c, 'x', 130) // a slip
        await nudge(c, 'x', -130)
        await climb({ x: c, y: c })
        await c.getByRole('heading', { name: 'Sewn together!' }).waitFor()
        await c.getByText('Stairs. 1 slip.').waitFor()
        await shot(c, 'needle-done')
        await btn(c, 'Another one').click()
        await c.locator('[data-pattern=stairs] small', { hasText: '1 slip' }).waitFor()
        await shot(c, 'needle-choose')
        await c.locator('[data-pattern=heart]').click()
        await nudge(c, 'x', -90)
        await shot(c, 'needle-local')
      })(),
      (async () => {
        await together('needle', a, b)
        await a.locator('[data-pattern=stairs]').click()
        await b.locator('.pad').waitFor()
        const x = (await a.locator('.pad').getAttribute('data-axis')) === 'x' ? a : b
        const y = x === a ? b : a
        await nudge(y, 'y', -90)
        await Promise.all([a, b].map((p) => p.locator('.status', { hasText: '1 of 16' }).waitFor()))
        await Promise.all([shot(a, 'needle-online'), shot(b, 'needle-online-dark')])
        await nudge(y, 'y', -90)
        for (const [axis, by] of stairs.slice(1)) for (let i = 0; i < 2; i++) await nudge(axis === 'x' ? x : y, axis, by / 2)
        await Promise.all([a, b].map((p) => p.getByRole('heading', { name: 'Perfect!' }).waitFor()))
      })(),
    ])
  },

  async 'memory match: online hides the faces, alone keeps your best'() {
    const [a, b, c] = await Promise.all([player('Ife'), player('Kola', { dark: true }), player('Nneka')])
    const heard = []
    b.on('websocket', (w) => w.on('framereceived', ({ payload }) => String(payload).includes('"faces"') && heard.push(JSON.parse(payload).view)))
    const flip = async (p, i) => {
      const card = p.locator(`.mem[data-i="${i}"]`)
      await card.click()
      await p.waitForFunction((k) => !document.querySelector(`.mem[data-i="${k}"]`).ariaLabel.includes('face down'), i)
      return (await card.getAttribute('aria-label')).split(': ')[1].split(',')[0]
    }
    await Promise.all([
      (async () => {
        await together('memory', a, b)
        const p = await Promise.any([a, b].map((x) => x.locator('.mem:enabled').first().waitFor().then(() => x)))
        const first = await flip(p, 0)
        const second = await flip(p, 13)
        const other = first === second ? p : p === a ? b : a
        await yours(other).waitFor()
        await a.waitForTimeout(400)
        assert.equal(await a.locator('.mem.is-up').count(), 2)
        assert.equal(await b.locator('.mem.is-up').count(), 2)
        assert(heard.length && heard.every((v) => !('cards' in v) && v.faces.filter((f) => f !== null).length <= 2), 'faces stay on the server')
        await Promise.all([shot(a, 'memory-online'), shot(b, 'memory-online-dark')])
      })(),
      (async () => {
        await c.goto(`${BASE}/memory/`)
        await c.locator('.mode-chip', { hasText: 'Alone' }).waitFor()
        const seen = {}
        for (let i = 0; i < 24; i += 2) for (const k of [i, i + 1]) seen[k] = await flip(c, k)
        for (let i = 0; i < 24; i++) {
          if ((await c.locator(`.mem[data-i="${i}"]`).getAttribute('aria-label')).includes('found')) continue
          await flip(c, i)
          await flip(c, Object.keys(seen).find((k) => Number(k) !== i && seen[k] === seen[i]))
        }
        await c.getByText(/tries\. Your best so far/).waitFor()
        assert((await c.evaluate(() => JSON.parse(localStorage.getItem('memory:settings')).best)) >= 12)
        await shot(c, 'memory-alone')
        // and against a computer
        await btn(c, 'Players').click()
        await c.getByRole('radio', { name: 'vs 1' }).click()
        await flip(c, 0)
        await flip(c, 1)
        await c.locator('.status', { hasText: /Bobbin's turn|Your turn/ }).waitFor()
      })(),
    ])
  },

  // nothing is really sent: the server's answers are played by the test
  async 'feedback: from the hub, a table game and Fabricman; words survive a failure'() {
    const p = await player('Dee')
    const sent = []
    let status = 500
    await p.route('**/api/feedback', (r) => {
      sent.push(JSON.parse(r.request().postData()))
      return r.fulfill({ status })
    })
    await p.goto(BASE)
    await btn(p, 'Ask for a game', false).click()
    await p.locator('.feedback-text').fill('Ayo')
    await shot(p, 'feedback')
    await btn(p, 'Send').click()
    await p.getByText("That didn't send").waitFor()
    assert.equal(await p.locator('.feedback-text').inputValue(), 'Ayo')
    status = 204
    await btn(p, 'Send').click()
    await p.getByText('Thank you!').waitFor()
    await btn(p, 'Done').click()
    await p.locator('.feedback').waitFor({ state: 'detached' })
    for (const [g, menu, open] of [['tictactoe', 'Menu', 'Send feedback or ask for a game'], ['whot', 'Menu', 'Send feedback or ask for a game'], ['stitchfour', 'Menu', 'Send feedback or ask for a game'], ['fabricman', 'Pause and menu', 'Send feedback']]) {
      await p.goto(`${BASE}/${g}/`)
      await btn(p, menu).click()
      await btn(p, open).click()
      await p.waitForTimeout(400)
      await p.locator('.feedback-text').click()
      await p.keyboard.type('More snakes')
      await shot(p, `feedback-${g}`)
      await btn(p, 'Send').click()
      await p.getByText('Thank you!').waitFor()
      await p.keyboard.press('Escape')
      await p.locator('.feedback').waitFor({ state: 'detached' })
    }
    assert.deepEqual(sent.map((s) => [s.kind, s.from, s.text]), [['game', null, 'Ayo'], ['game', null, 'Ayo'], ...['tictactoe', 'whot', 'stitchfour', 'fabricman'].map((g) => ['idea', g, 'More snakes'])])
    // and the real one refuses rubbish and other sites
    const post = (body, origin) => fetch(`${BASE}/api/feedback`, { method: 'POST', body, headers: origin ? { origin } : {} }).then((r) => r.status)
    assert.equal(await post('{}', new URL(BASE).origin), 400)
    assert.equal(await post(JSON.stringify({ kind: 'game', text: 'hello', from: null }), 'https://example.com'), 400)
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
        await w.goto(`${BASE}/scribble/`)
        await yours(w).waitFor()
        await w.waitForTimeout(1200) // word list
        await btn(w, 'Swap').click()
        await btn(w, 'Pass turn').click()
        await w.waitForFunction(() => document.querySelectorAll('.cell[role=img]').length > 1)
        await yours(w).waitFor()
        await w.waitForTimeout(500)
        await shot(w, 'scribble-bot')
        await w.locator('.mode-chip').click()
        await w.locator('.choice', { hasText: 'Pass & play' }).click()
        await w.waitForTimeout(300)
        const again = btn(w, 'New game')
        if (await again.count()) await again.click()
        await w.getByText("Tap when you're ready").waitFor()
        assert.equal(await w.locator('.rack-tile').first().isVisible(), false)
        await shot(w, 'scribble-cover')
        await w.getByText("Tap when you're ready").click()
        await w.locator('.rack-tile').first().waitFor()
      })(),
    ])
  },

  async 'Whot: played cards never stay behind to cover the pile'() {
    const [a, b] = await Promise.all([player('Ada'), player('Ben')])
    const code = Array.from({ length: 6 }, () => 'BCDFGHJKMNPQRTVWXY'[Math.floor(Math.random() * 18)]).join('')
    for (const p of [a, b]) await p.goto(`${BASE}/whot/?room=${code}`)
    await btn(a, 'Deal cards').click()
    for (let i = 0; i < 24; i++) {
      const up = await Promise.any([a, b].map((p) => p.waitForFunction(() => document.querySelector('.market:enabled')).then(() => p))).catch(() => null)
      if (!up || (await btn(a, 'Play again').count())) break
      const card = up.locator('.card.is-live:not([aria-label^=Whot])').first()
      // fanned cards overlap, so go through the page rather than a point on it
      await ((await card.count()) ? card : up.locator('.market')).dispatchEvent('click')
      await up.waitForTimeout(150)
      // on show: the last four played, and only the top one is named
      for (const p of [a, b]) assert.ok((await p.locator('.card:not([aria-label])').count()) <= 3, `old cards left on the table after ${i + 1} moves`)
    }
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

  async 'saved groups: name it, come back, remove someone, old links die'() {
    const [a, b, c] = await Promise.all([player('Abi'), player('Bola', { dark: true }), player('Chi')])
    await a.goto(BASE)
    await btn(a, 'Start a group').waitFor()
    assert.equal(await btn(a, 'Your groups').count(), 0) // nothing to show, so no button
    const code = await newGroup(a)
    for (const p of [b, c]) {
      await p.goto(`${BASE}/?room=${code}`)
      await a.getByText(p === b ? 'Bola' : 'Chi').waitFor()
    }
    await btn(a, 'Name this group').click()
    await a.getByLabel('Name', { exact: true }).fill('Sunday Whot')
    await shot(a, 'group-settings')
    await a.keyboard.press('Enter')
    await b.getByRole('heading', { name: 'Sunday Whot' }).waitFor()
    await btn(a, 'Done').click()
    await shot(b, 'group-named')

    // step out: it's in the list, with who's there now, and your place is kept
    await btn(b, 'Leave for now').click()
    await b.waitForTimeout(400)
    await shot(b, 'hub-with-groups')
    await btn(b, 'Your groups').click()
    await b.getByText('2 here now').waitFor()
    await b.waitForTimeout(300)
    await shot(b, 'group-list')
    await btn(b, 'Sunday Whot', false).click()
    await b.locator('.people li').nth(2).waitFor()
    assert.equal(await b.locator('.people li').count(), 3)
    await btn(b, 'Leave for now').click()

    // the owner removes Chi: everyone else gets the new code, by themselves
    await btn(a, 'Group settings').click()
    await btn(a, 'Remove Chi').click()
    await btn(a, 'Yes, remove Chi').click()
    await c.getByText('You were taken out').waitFor()
    await btn(c, 'Start a group').waitFor()
    assert.equal(await btn(c, 'Your groups').count(), 0)
    await a.waitForFunction((old) => [...document.querySelectorAll('.room-char')].map((e) => e.textContent).join('') !== old && document.querySelectorAll('.friends .people li').length === 2, code)
    await c.goto(`${BASE}/?room=${code}`)
    await c.getByText('That link no longer works').waitFor()
    await btn(b, 'Your groups').click()
    await b.getByText('1 here now').waitFor()
    await btn(b, 'Sunday Whot', false).click()
    await a.locator('.friends .people li:not(.is-away)').nth(1).waitFor()

    // an old link still works for a member; leaving for good clears it from the list
    await b.goto(`${BASE}/?room=${code}`)
    await btn(b, 'Group settings').click()
    await btn(b, 'Leave for good').click()
    await btn(b, 'Sure? Your wins here will go').click()
    await btn(b, 'Start a group').waitFor()
    assert.equal(await btn(b, 'Your groups').count(), 0)
  },

  async 'another device: a code brings your name, groups and scores, once'() {
    const [a, b, c] = await Promise.all([player('Abi'), player('Someone', { dark: true }), player('Chi')])
    const code = await newGroup(a)
    await c.goto(`${BASE}/?room=${code}`)
    await a.getByText('Chi').waitFor()
    await a.evaluate(() => localStorage.setItem('chess:settings', '{"level":"hard"}'))
    await b.goto(BASE)
    await b.evaluate(() => localStorage.setItem('ludo:settings', '{"level":"easy"}'))
    const menu = (p) => btn(p, 'Your name and settings').click()
    await menu(a)
    await shot(a, 'move-menu')
    await btn(a, 'Use on another device').click()
    await shot(a, 'move-start')
    const offer = async () => {
      await btn(a, 'Get a code').click()
      await a.getByRole('heading', { name: 'Your code' }).waitFor()
      return (await a.locator('#settings .room-char').allTextContents()).join('')
    }
    const first = await offer()
    await shot(a, 'move-code')
    // typed in
    await menu(b)
    await btn(b, 'Use on another device').click()
    await b.getByLabel('Code from your other device').fill(first)
    await btn(b, 'Use').click()
    await shot(b, 'move-arrive')
    await btn(b, 'Bring them').click()
    await btn(b, 'Your groups').click()
    await b.locator('.groups .choice', { hasText: 'Chi' }).click()
    await b.getByText('Abi (you)').waitFor()
    assert.equal(await b.locator('.friends .people li').count(), 2) // the same person, not a third
    assert.deepEqual(await b.evaluate(() => [localStorage.getItem('chess:settings'), localStorage.getItem('ludo:settings')]), ['{"level":"hard"}', null])
    // only once, by link too
    await c.goto(`${BASE}/#move=${first}`)
    await btn(c, 'Bring them').click()
    await c.getByText('That code is used up').waitFor()
    assert.equal(await c.evaluate(() => JSON.parse(localStorage.getItem('games:profile')).name), 'Chi')
  },

  async 'files are kept, misses never are'() {
    const cache = async (path) => {
      const r = await fetch(BASE + path)
      return [r.status, r.headers.get('cache-control')]
    }
    const html = await (await fetch(BASE)).text()
    const [status, kept] = await cache(/\/assets\/hub-[^"]+\.js/.exec(html)[0])
    assert.equal(status, 200)
    assert.match(kept, /immutable/)
    for (const gone of ['/assets/gone-123.js', '/hub/gone.webp']) assert.deepEqual(await cache(gone), [404, 'no-store'])
    // touching a game fetches its files
    const page = await (await browser.newContext({ serviceWorkers: 'block', hasTouch: true })).newPage()
    await page.goto(BASE)
    const script = page.waitForRequest((r) => /\/assets\/whot-.*\.js$/.test(r.url()))
    await page.locator('[data-game=whot]').dispatchEvent('pointerdown')
    await script
  },

  async 'chat: still in reach, and seen, after someone wins'() {
    const talk = async (game, from, to) => {
      await Promise.all([from, to].map((p) => p.locator('.result').waitFor()))
      await from.waitForTimeout(700)
      await btn(from, 'Chat').click() // fails if anything covers it
      await btn(from, 'Good game').click()
      await Promise.all([from, to].map((p) => p.locator('.bubble', { hasText: 'Good game' }).waitFor()))
      await from.waitForTimeout(250)
      // on top of everything, and on the screen
      const seen = await Promise.all([from, to].map((p) => p.locator('.bubble', { hasText: 'Good game' }).evaluate((e) => {
        for (let n = e; n; n = n.parentElement) n.style.pointerEvents = 'auto' // some are see-through to taps
        const r = e.getBoundingClientRect()
        return r.left >= 0 && r.right <= innerWidth && e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
      })))
      await Promise.all([shot(from, `after-win-${game}`), shot(to, `after-win-${game}-them`)])
      assert.deepEqual(seen, [true, true], game)
    }
    await Promise.all([
      (async () => {
        const [a, b] = await Promise.all([player('Bo'), player('Cleo', { dark: true })])
        await together('chess', a, b)
        const w = await Promise.any([a, b].map((p) => live(p).waitFor().then(() => p)))
        await btn(w, 'Resign').click()
        await btn(w, 'Sure?').click()
        await talk('chess', a, b)
      })(),
      (async () => {
        const [a, b] = await Promise.all([player('Dan'), player('Efe')])
        const code = await newGroup(a)
        await Promise.all([a, b].map((p) => p.goto(`${BASE}/stitchfour/?room=${code}`)))
        const live = (p) => p.locator('.board-input.is-live')
        const x = await Promise.any([a, b].map((p) => live(p).waitFor().then(() => p)))
        const o = x === a ? b : a
        for (const [p, c] of [[x, 0], [o, 1], [x, 0], [o, 1], [x, 0], [o, 1], [x, 0]]) {
          await live(p).waitFor()
          await p.waitForTimeout(400) // the last piece is still falling
          await drop(p, c)
        }
        await talk('stitchfour', o, x)
      })(),
      (async () => {
        const [a, b] = await Promise.all([player('Gbe'), player('Hana')])
        const code = await newGroup(a)
        await Promise.all([a, b].map((p) => p.goto(`${BASE}/whot/?room=${code}`)))
        await Promise.any([a, b].map((p) => btn(p, 'Deal cards').click()))
        for (let i = 0; i < 400 && !(await a.locator('.result').count()); i++)
          for (const p of [a, b]) {
            const card = p.locator('.card.is-live').first()
            if (await card.count()) await card.click({ timeout: 400, force: true }).catch(() => {})
            else await p.locator('.market').click({ timeout: 300, force: true }).catch(() => {})
            const shape = p.locator('.shape-btn').first()
            if (await shape.count()) await shape.click({ timeout: 500 }).catch(() => {})
          }
        await talk('whot', a, b)
      })(),
    ])
  },

  async 'hold: a friend drops and comes back, then the game is ended with no loser'() {
    const [a, b] = await Promise.all([player('Kemi'), player('Leo')])
    await together('chess', a, b)
    const white = await Promise.any([a, b].map((p) => live(p).waitFor().then(() => p)))
    const black = white === a ? b : a
    const [url, who] = [black.url(), black === a ? 'Kemi' : 'Leo']
    await black.goto(`${BASE}/icon.svg`)
    await white.locator('.status', { hasText: `Waiting for ${who}` }).waitFor()
    assert.equal(await live(white).count(), 0) // nobody moves meanwhile
    await white.getByRole('heading', { name: `${who} is away` }).waitFor({ timeout: 12_000 })
    await shot(white, 'hold-away')
    await btn(white, 'Keep waiting').click()
    await white.locator('.hold').waitFor({ state: 'detached' })
    await black.goto(url)
    await live(white).waitFor()
    await move(white, 'e2', 'e4')
    await live(black).waitFor()
    await white.goto(`${BASE}/icon.svg`)
    await btn(black, 'End game').click({ timeout: 14_000 })
    await black.getByRole('heading', { name: 'Game ended' }).waitFor()
    await black.waitForTimeout(400)
    await shot(black, 'hold-ended')
    assert.equal(await black.locator('.totals').count(), 0)
  },

  async 'hold: ask for a pause, close the app, come back and resume'() {
    await Promise.all(
      ['whot', 'stitchfour', 'checkers', 'needle'].map(async (game, i) => {
        const [a, b] = await Promise.all([player('Ada', { dark: i % 2 === 1 }), player('Bim', { phone: false })])
        if (game === 'stitchfour') {
          const code = await newGroup(a)
          await b.goto(`${BASE}/?room=${code}`)
          await a.locator('.people li').nth(1).waitFor()
          await a.locator('[data-game=stitchfour]').click()
          await Promise.all([at(a, game), at(b, game)])
        } else await together(game, a, b)
        const ask = async (p) => {
          await btn(p, 'Menu').click()
          await btn(p, 'Pause').click()
        }
        await a.waitForTimeout(1200)
        await ask(a)
        await b.getByRole('heading', { name: 'Ada wants a pause' }).waitFor()
        await shot(b, `hold-ask-${game}`)
        await btn(b, 'Not now').click()
        await a.getByText('No pause right now').waitFor()
        await ask(b)
        await btn(a, 'Pause').click()
        await Promise.all([a, b].map((p) => p.getByRole('heading', { name: 'Paused' }).waitFor()))
        await a.waitForTimeout(300)
        await Promise.all([shot(a, `hold-pause-${game}`), shot(b, `hold-pause-${game}-desktop`)])
        const url = b.url()
        await b.goto(`${BASE}/icon.svg`)
        await b.goto(url)
        await btn(b, 'Resume').click()
        await a.getByRole('heading', { name: '3' }).waitFor()
        await Promise.all([a, b].map((p) => p.locator('.hold').waitFor({ state: 'detached' })))
        assert.equal(await a.locator('.app[data-paused]').count(), 0)
      }),
    )
  },

  async 'hold: three friends, play on without the one who left'() {
    const all = await Promise.all([player('Oba'), player('Pip'), player('Quin')])
    await together('dots', ...all)
    await Promise.any(all.map((p) => p.locator('.dots.is-live').waitFor()))
    await all[2].goto(`${BASE}/icon.svg`)
    await all[0].getByRole('heading', { name: 'Quin is away' }).waitFor({ timeout: 14_000 })
    await shot(all[0], 'hold-three')
    await btn(all[1], 'Play on without Quin').click()
    await Promise.any([0, 1].map((i) => all[i].locator('.dots.is-live').waitFor()))
    await all[0].locator('.hold').waitFor({ state: 'detached' })
  },

  async 'hold: out of time asks the other one instead of losing'() {
    const [a, b] = await Promise.all([player('Ivy'), player('Jon')])
    await together('tictactoe', a, b)
    const mine = (p) => p.locator('.ttt.is-live')
    const x = await Promise.any([a, b].map((p) => mine(p).waitFor().then(() => p)))
    const o = x === a ? b : a
    await o.getByRole('heading', { name: /ran out of time/ }).waitFor({ timeout: 52_000 })
    await shot(o, 'hold-slow')
    await x.locator('.status', { hasText: 'Out of time, play now' }).waitFor()
    await x.locator('.ttt [data-i="0"]').click() // late is fine
    await mine(o).waitFor()
    await o.locator('.hold').waitFor({ state: 'detached' })
  },

  async 'fabricman hold: pause together, then one drops'() {
    const [a, b] = await Promise.all([player('Ada'), player('Ben')])
    const code = await newGroup(a)
    await Promise.all([a, b].map((p) => p.goto(`${BASE}/fabricman/?room=${code}`)))
    await Promise.all([a, b].map((p) => p.locator('.card').waitFor({ state: 'detached' })))
    await a.waitForTimeout(1500)
    await btn(a, 'Pause and menu').click()
    await btn(a, 'Pause').click()
    await btn(b, 'Pause').click()
    await a.getByRole('heading', { name: 'Paused' }).waitFor()
    await shot(a, 'hold-fabricman')
    await btn(a, 'Resume').click()
    await b.getByRole('heading', { name: '2' }).waitFor()
    await Promise.all([a, b].map((p) => p.locator('.card').waitFor({ state: 'detached' })))
    await b.goto(`${BASE}/icon.svg`)
    await a.getByRole('heading', { name: 'Ben is away' }).waitFor({ timeout: 14_000 })
    await shot(a, 'hold-fabricman-away')
    await btn(a, 'End game').click()
    await a.getByRole('heading', { name: 'Game ended' }).waitFor()
  },

  async 'fabricman online: friends share a hoop, one leaves, the win counts'() {
    const [ada, ben] = await Promise.all([player('Ada <b>'), player('Ben', { phone: false, dark: true })])
    const code = await newGroup(ada)
    await ben.goto(`${BASE}/?room=${code}`)
    await ada.getByText('Ben').waitFor()
    await ada.locator('[data-game=fabricman]').click()
    await Promise.all([at(ada, 'fabricman'), at(ben, 'fabricman')])
    const on = async () => {
      await Promise.all([ada.getByText('Ben', { exact: true }).waitFor(), ben.getByText('Ada <b>', { exact: true }).waitFor()])
      await Promise.all([ada, ben].map((p) => p.locator('.card').waitFor({ state: 'detached' })))
    }
    await on()
    await ada.waitForTimeout(2500)
    for (const k of ['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown']) {
      await Promise.all([ada, ben].map((p) => p.keyboard.press(k)))
      await ada.waitForTimeout(500)
    }
    await Promise.all([shot(ada, 'fabricman-online'), shot(ben, 'fabricman-online-desktop-dark')])
    await ada.reload() // a refresh keeps your seat
    await on()
    // Ben goes back to the hub's list by leaving: Ada wins and the group knows
    await btn(ben, 'Pause and menu').click()
    await btn(ben, 'Leave game').click()
    await ada.getByRole('heading', { name: 'You win' }).waitFor()
    await ada.waitForTimeout(400)
    await shot(ada, 'fabricman-result')
    await ada.getByRole('link', { name: 'All games' }).click()
    await ada.locator('.people li', { hasText: 'Ada' }).getByText('1 win').waitFor()
    // back in, alone: the old round is gone and the link is there to share
    await ada.locator('[data-game=fabricman]').click()
    await ada.getByText('Waiting for your friend').waitFor()
    await shot(ada, 'fabricman-waiting')
    await ben.goto(`${BASE}/fabricman/?room=${code}`)
    await on()
    // a third watches, and takes the loser's seat
    const cy = await player('Cy')
    await cy.goto(`${BASE}/fabricman/?room=${code}`)
    await cy.getByText("Watching. You're next").waitFor()
    await ada.getByText('1 watching').waitFor()
    await cy.waitForTimeout(3500)
    await shot(cy, 'fabricman-watching')
    await btn(ben, 'Pause and menu').click()
    await btn(ben, 'Leave game').click()
    await cy.waitForTimeout(1500)
    await shot(cy, 'fabricman-watch-result')
    await cy.getByRole('heading', { name: /^Ada.* wins$/ }).waitFor()
    await btn(ada, 'Rematch').click()
    await cy.getByText('Ready?').waitFor()
    await cy.waitForTimeout(400)
    await shot(cy, 'fabricman-seated')
  },

  async 'three friends: a game for two takes turns; late friend can join'() {
    const [a, b, c] = await Promise.all([player('Cy'), player('Di'), player('Ed')])
    const code = await newGroup(a)
    await Promise.all([b.goto(`${BASE}/?room=${code}`), c.goto(`${BASE}/?room=${code}`)])
    await a.locator('.people li').nth(2).waitFor()
    await a.getByText('2 at a time, take turns').first().waitFor()
    await a.locator('[data-game=stitchfour]').click()
    await Promise.all([a, b, c].map((p) => at(p, 'stitchfour')))
    await Promise.any([a, b, c].map((p) => p.getByText('Watching').waitFor()))
    await Promise.all([a, b, c].map((p) => p.goto(`${BASE}/?room=${code}`)))
    await a.getByText('Everyone here?').waitFor()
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
    await btn(d, 'Leave for now').click()
    await btn(d, 'Start a group').waitFor()
    await d.goto(`${BASE}/whot/`)
    await d.waitForTimeout(1200)
    await btn(a, 'Menu').waitFor()
    assert.equal(await d.getByText('at the table').count(), 0)
  },

  async 'more friends than seats: they watch, chat, and take turns'() {
    const all = await Promise.all(['Ada', 'Ben', 'Cora', 'Dayo', 'Efe', 'Femi'].map((n, i) => player(n, { dark: i === 5 })))
    const code = Array.from({ length: 6 }, () => 'BCDFGHJKMNPQRTVWXY'[Math.floor(Math.random() * 18)]).join('')
    const [ada, ben, , , efe, femi] = all
    for (const p of all) {
      await p.goto(`${BASE}/whot/?room=${code}`)
      await p.getByText(/at the table|Waiting for|You're next|in line/).first().waitFor()
    }
    await efe.getByText("You're next").first().waitFor()
    await femi.getByText('2nd in line').first().waitFor()
    await ada.getByText('2 watching').waitFor()
    await btn(ada, 'Deal cards').click()
    await ada.locator('.market').waitFor()
    await efe.waitForTimeout(900)
    await Promise.all([shot(ada, 'watch-player'), shot(efe, 'watch-whot'), shot(femi, 'watch-whot-dark')])
    // they see the table, but not one hand
    assert.equal(await efe.locator('.card').count(), 1)
    assert.equal(await efe.locator('.card.is-live').count(), 0)
    // and can talk, though not over the players
    await btn(efe, 'Chat').click()
    assert.equal(await btn(efe, 'Record a voice note').count(), 0)
    await efe.getByLabel('Message', { exact: true }).fill('I can see your face from here, just play the card and let us go home')
    await btn(efe, 'Send').click()
    await ada.getByText('Efe: I can see your face').waitFor()
    await ada.waitForTimeout(400)
    await shot(ada, 'watch-chat')
    // someone walks out: whoever is next has the seat, and plays the next round
    await btn(ben, 'Menu').click()
    await btn(ben, 'All games', false).click()
    await btn(ben, 'Leave game').click()
    await efe.getByText("You're in the next round").waitFor()
    await femi.getByText("You're next").first().waitFor()

    // two seats: the winner stays, and everyone gets a turn
    await ben.context().close()
    all.splice(1, 1)
    await Promise.all(all.map((p) => p.goto(`${BASE}/?room=${code}`)))
    await ada.getByText('Everyone here?').waitFor()
    await ada.locator('[data-game=tictactoe]').click()
    await Promise.all(all.map((p) => at(p, 'tictactoe')))
    await Promise.any(all.map((p) => btn(p, 'Start game').click()))
    await Promise.any(all.map((p) => p.getByText('3rd in line').waitFor()))
    await ada.waitForTimeout(500)
    const line = (await Promise.all(all.map(async (p) => [(await p.locator('.watch-chip.is-me').allTextContents())[0] ?? '', p]))).sort((a, b) => a[0].localeCompare(b[0]))
    const two = line.slice(0, 2).map((l) => l[1]) // no place in the line: they play
    const third = line.at(-1)[1] // "You're next" sorts last
    const name = await third.evaluate(() => JSON.parse(localStorage.getItem('games:profile')).name)
    for (const i of [0, 3, 1, 4, 2]) {
      const mover = await Promise.any(two.map((p) => p.locator('.ttt.is-live').waitFor().then(() => p)))
      await mover.locator(`.ttt [data-i="${i}"]`).click()
      await mover.waitForTimeout(250)
    }
    const winner = await Promise.any(two.map((p) => p.getByRole('heading', { name: 'You win!' }).waitFor().then(() => p)))
    const loser = two.find((p) => p !== winner)
    await loser.getByText(`${name} plays next. You're back in line.`).waitFor()
    await winner.getByText(`${name} plays next`).waitFor()
    await third.getByText("You're up next").waitFor()
    assert.equal(await btn(loser, 'Play again').count(), 0)
    await loser.waitForTimeout(500)
    await Promise.all([shot(winner, 'watch-winner'), shot(loser, 'watch-loser'), shot(third, 'watch-result')])
    await btn(winner, 'Play again').click()
    await third.getByText("You're in", { exact: true }).waitFor()
    await loser.locator('.watch-chip.is-me', { hasText: '3rd in line' }).waitFor()
    await shot(loser, 'watch-board')
  },

  async 'Stitch Four: a third watches, the winner stays'() {
    const all = await Promise.all(['Ada', 'Ben', 'Cora'].map((n) => player(n)))
    const code = Array.from({ length: 6 }, () => 'BCDFGHJKMNPQRTVWXY'[Math.floor(Math.random() * 18)]).join('')
    const [ada, ben, cora] = all
    for (const p of all) {
      await p.goto(`${BASE}/stitchfour/?room=${code}`)
      await p.getByText(/Waiting|'s turn|Your turn/).first().waitFor()
    }
    await cora.locator('.watch-chip.is-me', { hasText: "You're next" }).waitFor()
    await ada.getByText('1 watching').waitFor()
    await shot(cora, 'watch-stitchfour')
    // Ada walks out: Ben wins, Cora has the seat
    await btn(ada, 'Menu').click()
    await btn(ada, 'All games', false).click()
    await btn(ada, 'Leave game').click()
    await ben.getByRole('heading', { name: /^You win/ }).waitFor()
    await cora.getByRole('heading', { name: 'Ben wins' }).waitFor()
    await cora.waitForTimeout(500)
    await shot(cora, 'watch-stitchfour-result')
    await btn(ben, 'Rematch').click()
    await Promise.any([ben, cora].map((p) => p.getByText('Your turn').first().waitFor()))
    assert.equal(await cora.locator('.watch-chip').count(), 0)
  },

  async 'chat: your own phrases and emojis, in every game; a reported player goes quiet'() {
    const [a, b] = await Promise.all([player('Ngo'), player('Pam', { dark: true })])
    await together('whot', a, b)
    const open = async (p) => {
      await p.waitForTimeout(1600) // sending has a short pause
      await btn(p, 'Chat').click()
    }
    await open(a)
    await shot(a, 'chat')
    await btn(a, 'Change these').click()
    await a.getByLabel('Phrase 1', { exact: true }).fill('  Abeg   play! ')
    await a.getByLabel('Phrase 6', { exact: true }).fill('Omo see this person ehn!')
    await a.getByLabel('Emoji 6', { exact: true }).fill('🇳🇬')
    await a.getByLabel('Emoji 1', { exact: true }).fill('no')
    await a.waitForTimeout(400)
    await shot(a, 'chat-edit')
    await btn(a, 'Save').click()
    await btn(a, 'Go to market!').waitFor()
    assert.equal(await btn(a, 'Hurry up').count(), 0)
    await shot(a, 'chat-own')
    await btn(a, 'Abeg play!').click()
    await b.locator('.bubble', { hasText: 'Abeg play!' }).waitFor()
    await open(a)
    await btn(a, 'Omo see this person ehn!').click()
    await b.locator('.bubble', { hasText: 'Omo see this' }).waitFor()
    await b.waitForTimeout(350)
    await shot(b, 'chat-bubble')
    await open(a)
    await btn(a, 'Send 🇳🇬').click()
    await b.locator('.bubble.is-emoji').waitFor()

    // typed: pops up, then it's gone
    const long = 'If you play that card again ehn, we are not friends till after the wedding'
    await open(a)
    assert(await btn(a, 'Send').isDisabled())
    await a.getByLabel('Message', { exact: true }).fill(`  ${long}  `)
    await a.waitForTimeout(300)
    await shot(a, 'chat-type')
    await a.getByLabel('Message', { exact: true }).press('Enter')
    await b.locator('.bubble', { hasText: long }).waitFor()
    await b.waitForTimeout(600)
    await Promise.all([shot(a, 'chat-typed-mine'), shot(b, 'chat-typed')])
    const box = await b.locator('.bubble').boundingBox()
    assert(box.x >= 0 && box.x + box.width <= 390, `off the screen: ${box.x} + ${box.width}`)
    await b.waitForTimeout(2200) // long enough to read
    assert.equal(await b.locator('.bubble').count(), 1)
    await b.locator('.bubble').waitFor({ state: 'detached' })

    // the same set in another game
    for (const [game, seatsReady] of [['stitchfour', '.board-input'], ['chess', '.squares']]) {
      const code = 'ABCDEFGHJKMNPQRSTUVWXYZ'.split('').sort(() => Math.random() - 0.5).slice(0, 6).join('')
      await Promise.all([a, b].map((p) => p.goto(`${BASE}/${game}/?room=${code}`)))
      await a.locator(seatsReady).first().waitFor()
      await open(a)
      await a.getByLabel('Message', { exact: true }).fill(long)
      await btn(a, 'Send').click()
      await b.locator('.bubble', { hasText: long }).waitFor()
      await b.waitForTimeout(400)
      await shot(b, `chat-typed-${game}`)
    }

    await open(b)
    await btn(b, 'Mute or report').click()
    await btn(b, 'Report Ngo').click()
    await b.getByRole('heading', { name: 'Report Ngo' }).waitFor()
    await b.waitForTimeout(400)
    await shot(b, 'chat-report')
    if (!BASE.includes('localhost')) return // a real report would reach the owner
    await btn(b, 'Send report').click()
    await btn(b, 'Done').click()
    await open(a)
    await btn(a, 'Abeg play!').click()
    await b.waitForTimeout(700)
    assert.equal(await b.locator('.bubble').count(), 0)
  },

  async 'voice notes: a friend hears it, muting stops it'() {
    const [a, b] = await Promise.all([player('Abi'), player('Bola', { dark: true })])
    // what reaches the speaker
    await b.addInitScript(() => {
      window.heard = []
      const put = AudioBuffer.prototype.copyToChannel
      AudioBuffer.prototype.copyToChannel = function (d, ...rest) {
        window.heard.push({ secs: d.length / this.sampleRate, peak: d.reduce((m, v) => Math.max(m, Math.abs(v)), 0) })
        return put.call(this, d, ...rest)
      }
    })
    await together('checkers', a, b)
    const say = async (ms, name) => {
      await a.waitForTimeout(3600) // a short rest between notes
      await btn(a, 'Chat').click()
      await btn(a, 'Record a voice note').click()
      await a.getByText('0:00').waitFor()
      await a.waitForTimeout(ms)
      if (name) await shot(a, name)
      await btn(a, 'Send').click()
      await a.locator('.voice-bubble').waitFor()
    }
    await say(1600, 'voice-recording')
    await btn(b, 'Stop the voice note').waitFor() // plays by itself
    await shot(b, 'voice-bubble')
    const [first] = await b.evaluate(() => window.heard)
    assert.ok(first.secs > 1 && first.secs < 7 && first.peak > 0.5, JSON.stringify(first))
    await b.getByRole('button', { name: /^Play the voice note/ }).waitFor()

    await btn(b, 'Chat').click()
    await btn(b, 'Mute or report').click()
    await btn(b, 'Mute Abi').click()
    await btn(b, 'Unmute Abi').waitFor()
    await shot(b, 'voice-mute')
    await btn(b, 'Close').click()
    await b.locator('.voice-bubble').waitFor({ state: 'detached' })
    await say(900)
    await b.waitForTimeout(600)
    assert.equal(await b.locator('.voice-bubble').count(), 0)
    await b.reload() // still muted
    await btn(b, 'Chat').click()
    await btn(b, 'Mute or report').click()
    await btn(b, 'Unmute Abi').click()
    await btn(b, 'Close').click()
    await say(900)
    await b.locator('.voice-bubble').waitFor()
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
    ['whot', 'stitchfour', 'ludo', 'chess', 'scribble', 'checkers', 'snakes', 'tictactoe', 'dots', 'ayo', 'memory'].map((game) => [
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
      if (!['fabricman', 'knowme', 'needle'].includes(g)) await p.getByText('Kemi').first().waitFor() // the last two open on one phone
    }
    await p.goto(`${BASE}/fabricman/`)
    await p.getByRole('link', { name: 'All games' }).click()
    await p.waitForURL((u) => u.pathname === '/')
    assert.equal(await p.locator('.patch').first().getAttribute('data-game'), 'whot') // opened by address, so order stays

    const html = await (await fetch(`${BASE}/whot/?room=K7Q2MX`)).text()
    assert(/og:description" content="[^"]*K7Q2MX/.test(html), 'invite preview')
    assert.equal(new URL((await fetch(`${BASE}/patchwords/?room=K7Q2MX`)).url).pathname, '/scribble/')
    assert.equal((await fetch(`${BASE}/nope`)).status, 404)
    assert.equal((await fetch(`${BASE}/parties/whot-room/bad`)).status, 404)
  },

  // in a browser that doesn't say it's automated; the counts are caught here, never sent
  async 'a page whose files are missing mends itself'() {
    const page = await (await browser.newContext({ serviceWorkers: 'block' })).newPage()
    let missing = 2
    await page.route(/\/assets\/.*\.css$/, (r) => (missing-- > 0 ? r.fulfill({ status: 404, body: 'gone' }) : r.continue()))
    await page.goto(BASE)
    await page.waitForFunction(() => getComputedStyle(document.body).fontFamily.includes('Inter') && document.querySelectorAll('.patch').length > 8 && !sessionStorage.getItem('games:heal'))
    // gone for good: it gives up instead of reloading forever
    let loads = 0
    page.on('framenavigated', () => loads++)
    await page.evaluate(() => sessionStorage.setItem('games:heal', '4'))
    missing = 1e9
    await page.reload()
    await page.waitForTimeout(1500)
    assert.equal(loads, 1)
    assert.equal((await fetch(BASE)).headers.get('cache-control'), 'no-store')
  },

  async 'only someone who taps or scrolls is counted'() {
    const real = await chromium.launch({ args: ['--disable-blink-features=AutomationControlled'] })
    try {
      const visitor = async () => {
        const ctx = await real.newContext({ viewport: { width: 1280, height: 860 }, serviceWorkers: 'block' })
        const got = []
        await ctx.addInitScript(() => (navigator.sendBeacon = () => false)) // can't be caught: these wait for the next page instead
        await ctx.route('**/api/event', (r) => {
          got.push(...JSON.parse(r.request().postData()).events.map((e) => (e.game ? `${e.e}:${e.game}` : e.e)))
          return r.fulfill({ status: 204 })
        })
        return [await ctx.newPage(), got]
      }
      const [[bot, none], [p, got]] = [await visitor(), await visitor()]
      await Promise.all([
        (async () => {
          await bot.goto(`${BASE}/?room=K7Q2MX`)
          await bot.evaluate(() => {
            scrollTo(0, 300)
            document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
          })
          await bot.waitForTimeout(6500)
          await bot.goto(`${BASE}/chess/`)
          await bot.waitForTimeout(6500)
        })(),
        (async () => {
          await p.goto(BASE)
          await p.mouse.wheel(0, 200)
          await p.waitForTimeout(3500)
          await p.goto(`${BASE}/chess/`) // no touch needed here: we know this tab is a person's
          await p.waitForTimeout(6500)
        })(),
      ])
      assert.deepEqual(none, [])
      assert.deepEqual([...new Set(got)].filter((e) => !e.startsWith('game_')).sort(), ['app_open:chess', 'person', 'time', 'visit'])
      assert.equal(got.filter((e) => e === 'visit').length, 1)
    } finally {
      await real.close()
    }
  },

  // ADMIN_PASSCODE=… also signs in for real
  async 'stats page: closed without the passcode'() {
    const p = await player(null)
    await p.goto(`${BASE}/admin/stats`)
    await p.locator('#passcode').waitFor()
    assert.equal((await fetch(`${BASE}/api/admin/stats?days=7`)).status, 401)
    if (!process.env.ADMIN_PASSCODE) return
    await p.locator('#passcode').fill(process.env.ADMIN_PASSCODE)
    await btn(p, 'Open').click()
    await p.getByRole('radio', { name: 'All', exact: true }).click()
    await p.getByRole('radio', { name: /Games played/ }).click()
    await p.getByRole('cell', { name: 'Whot' }).waitFor()
    await shot(p, 'stats')
    await btn(p, 'Sign out').click()
    await p.locator('#passcode').waitFor()
    await p.reload()
    await p.locator('#passcode').waitFor()
  },

  async 'everything opens offline after one visit'() {
    const p = await player('Lu', { sw: 'allow' })
    await p.goto(BASE)
    await p.evaluate(() => navigator.serviceWorker.ready)
    await p.context().setOffline(true)
    for (const g of GAMES) {
      await p.goto(`${BASE}/${g}/`)
      await p.locator(g === 'fabricman' ? 'canvas' : '.mode-chip, .icon-btn.is-menu').first().waitFor()
    }
    await p.goto(BASE)
    await p.locator('.patch img').first().waitFor()
  },
}

const only = process.argv[2]
const queue = Object.entries(tests).filter(([n]) => !only || n.includes(only))
const results = []
// a few at a time: all at once is more browsers than a small machine can run
const lane = async () => {
  for (let next = queue.shift(); next; next = queue.shift()) {
    const [name, run] = next
    const t = Date.now()
    const windows = []
    const err = await opened.run(windows, run).then(() => null, (e) => e)
    console.log(`${err ? '✗' : '✓'} ${name} (${((Date.now() - t) / 1000).toFixed(1)}s)${err ? `\n  ${err.stack.slice(0, 700)}` : ''}`)
    results.push(!err)
    if (err && SHOTS) for (const [i, c] of windows.entries()) await c.pages()[0]?.screenshot({ path: `${SHOTS}/fail-${name.slice(0, 20).replace(/\W+/g, '-')}-${i}.png` }).catch(() => {})
    await Promise.all(windows.map((c) => c.close().catch(() => {})))
  }
}
await Promise.all(Array.from({ length: Number(process.env.LANES ?? 12) }, lane))
for (const p of new Set(problems)) console.log('console error:', p)
await browser.close()
process.exit(results.every(Boolean) && !problems.length ? 0 : 1)
