import './styles.css'
import { openFeedback } from '@kit/ui/feedback'
import { Game, STEP, type GameEvent } from './game/game'
import { BONUS_SPOT, type Dir } from './game/maze'
import {
  flutterOff, flutterOn, haptic, sfxBonus, sfxClear, sfxDeath, sfxEatMoth, sfxExtraLife, sfxPellet, sfxPower,
  sfxStart, sfxTap, suspendAudio, unlockAudio,
} from './lib/audio'
import { canInstall, install, isIOS, isStandalone, keepAwake, onInstallChange, setupPWA, updateIfIdle } from './lib/pwa'
import { bestFor, saveBest as storeBest, saveSettings, settings, type ThemePref } from './lib/settings'
import { applyPalette, C, type Theme } from './render/palette'
import { Renderer } from './render/renderer'
import { makeSprites } from './render/sprites'
import { drawStitchNumber, textCells } from './render/stitchfont'
import { Tips } from './ui/tips'

const game = new Game()
game.difficulty = settings().difficulty
const renderer = new Renderer()
const isTouch = matchMedia('(pointer: coarse)').matches

// ---------- DOM ----------

const h = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, html?: string) => {
  const el = document.createElement(tag)
  if (cls) el.className = cls
  if (html) el.innerHTML = html
  return el
}

const app = document.getElementById('app')!
const hud = h('header', 'hud')
const scoreBox = h('div', 'stat', '<span class="label">Score</span>')
const scoreCv = h('canvas')
scoreBox.append(scoreCv)
const bestBox = h('div', 'stat best', '<span class="label">Best</span>')
const bestCv = h('canvas')
bestBox.append(bestCv)
const menuBtn = h('button', 'icon-btn hud-end')
menuBtn.setAttribute('aria-label', 'Pause and menu')
menuBtn.innerHTML = `<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="5" y="4" width="3.4" height="12" rx="1.4" fill="currentColor"/><rect x="11.6" y="4" width="3.4" height="12" rx="1.4" fill="currentColor"/></svg>`
hud.append(scoreBox, bestBox, menuBtn)

const stage = h('main', 'stage')
stage.append(renderer.el)
const banner = h('div', 'banner')
banner.hidden = true
renderer.el.append(banner)

const shelf = h('div', 'shelf')
const livesCv = h('canvas', 'lives')
const levelEl = h('span', 'level')
const itemsCv = h('canvas', 'items')
shelf.append(livesCv, levelEl, itemsCv)

const tips = new Tips(stage)

app.append(hud, stage, shelf)

// ---------- input ----------

function steer(d: Dir) {
  if (game.phase === 'title' || game.phase === 'over') return
  game.steer(d)
  tips.swiped()
}

// swipe anywhere outside the pad and buttons; a long drag can turn several times
let swipe: { id: number; x: number; y: number } | null = null
app.addEventListener('pointerdown', (e) => {
  unlockAudio()
  if ((e.target as Element).closest('button, .card, input, label')) return
  swipe = { id: e.pointerId, x: e.clientX, y: e.clientY }
})
app.addEventListener('pointermove', (e) => {
  if (!swipe || e.pointerId !== swipe.id) return
  const dx = e.clientX - swipe.x
  const dy = e.clientY - swipe.y
  if (Math.hypot(dx, dy) < 14) return
  steer(Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 1 : 3) : dy < 0 ? 0 : 2)
  swipe.x = e.clientX
  swipe.y = e.clientY
})
const endSwipe = (e: PointerEvent) => {
  if (swipe && e.pointerId === swipe.id) swipe = null
}
app.addEventListener('pointerup', endSwipe)
app.addEventListener('pointercancel', endSwipe)

const KEYS: Record<string, Dir> = {
  ArrowUp: 0, KeyW: 0, ArrowLeft: 1, KeyA: 1, ArrowDown: 2, KeyS: 2, ArrowRight: 3, KeyD: 3,
}
window.addEventListener('keydown', (e) => {
  unlockAudio()
  if (e.code in KEYS) {
    e.preventDefault()
    if (!sheet) steer(KEYS[e.code])
    return
  }
  if (e.code === 'Escape' || e.code === 'KeyP') {
    if (sheet) closeSheet()
    else openSheet()
    return
  }
  if ((e.code === 'Enter' || e.code === 'Space') && !sheet && (game.phase === 'title' || game.phase === 'over')) {
    e.preventDefault()
    startGame()
  }
})

// ---------- HUD ----------

let shownScore = -1
let shownBest = -1
let shownLives = -1
let shownItems = ''
let shownLevel = -1
let mini: ReturnType<typeof makeSprites> | null = null

function drawNumber(cv: HTMLCanvasElement, n: number, cellCss: number, color = C.cord) {
  const dpr = Math.min(3, window.devicePixelRatio || 1)
  const s = String(n)
  const cell = cellCss * dpr
  const pad = cell * 0.4
  cv.width = Math.ceil(textCells(Math.max(s.length, 1) ? s : '0') * cell + pad * 2)
  cv.height = Math.ceil(5 * cell + pad * 2)
  cv.style.width = `${cv.width / dpr}px`
  cv.style.height = `${cv.height / dpr}px`
  drawStitchNumber(cv.getContext('2d')!, s, pad, pad, cell, color, n % 97)
}

function updateHud(force = false) {
  if (force || game.score !== shownScore) {
    shownScore = game.score
    drawNumber(scoreCv, game.score, 4.2, C.hero)
  }
  const best = Math.max(bestFor(game.difficulty), game.score)
  if (force || best !== shownBest) {
    shownBest = best
    drawNumber(bestCv, best, 3.4, C.cord)
  }
  const spare = game.phase === 'title' ? 2 : Math.max(0, game.lives - 1)
  const items = game.collected.join(',')
  if (force || spare !== shownLives || items !== shownItems) {
    shownLives = spare
    shownItems = items
    drawShelf(spare)
  }
  if (game.level !== shownLevel || force) {
    shownLevel = game.level
    levelEl.textContent = `Level ${game.level}`
  }
}

function drawShelf(spare: number) {
  const dpr = Math.min(3, window.devicePixelRatio || 1)
  const t = 15 // css px per mini tile
  if (!mini || mini.ts !== Math.round(t * dpr)) mini = makeSprites(Math.round(t * dpr))
  const step = t * 1.45 * dpr
  const paint = (cv: HTMLCanvasElement, imgs: HTMLCanvasElement[], rightAlign: boolean) => {
    const n = Math.max(1, imgs.length)
    cv.width = Math.ceil(step * n + t * dpr * 0.6)
    cv.height = Math.ceil(t * 1.9 * dpr)
    cv.style.width = `${cv.width / dpr}px`
    cv.style.height = `${cv.height / dpr}px`
    const ctx = cv.getContext('2d')!
    imgs.forEach((img, i) => {
      const k = (t * 1.6 * dpr) / img.width
      const x = rightAlign ? cv.width - (i + 1) * step : i * step
      ctx.drawImage(img, x, (cv.height - img.height * k) / 2, img.width * k, img.height * k)
    })
  }
  paint(livesCv, Array.from({ length: Math.min(spare, 5) }, () => mini!.hero[1][2]), false)
  paint(itemsCv, [...game.collected].reverse().map((k) => mini!.bonus[k]), true)
}

function showBanner(text: string | null, small?: string) {
  if (!text) {
    banner.hidden = true
    return
  }
  const [, y] = renderer.tileToCss(BONUS_SPOT.x, BONUS_SPOT.y)
  banner.style.top = `${y}px`
  banner.style.fontSize = `${Math.round(renderer.tile * 1.25)}px`
  banner.innerHTML = (small ? `<small>${small}</small>` : '') + text
  banner.hidden = false
}

// ---------- cards: title and game over ----------

let card: HTMLElement | null = null
function closeCard() {
  card?.remove()
  card = null
}

function titleCard() {
  closeCard()
  card = h('section', 'card')
  card.innerHTML = `
    <h1>Fabricman</h1>
    <p>Eat every stitch on the linen. Buttons turn the moths timid, so snip them while they flutter.</p>
    <button class="btn primary" id="play">Play</button>
    <p class="fine">${isTouch ? 'Swipe anywhere to move' : 'Arrow keys or WASD to move. P to pause'}</p>
    <button class="btn quiet" id="how">How to play</button>
    <a class="btn quiet" href="/">All games</a>`
  renderer.el.append(card)
  card.querySelector<HTMLButtonElement>('#play')!.onclick = startGame
  card.querySelector<HTMLButtonElement>('#how')!.onclick = () => howCard(titleCard)
}

function overCard(score: number, level: number, newBest: boolean) {
  closeCard()
  card = h('section', 'card')
  card.innerHTML = `
    <h2>Game over</h2>
    <div class="score"><canvas></canvas></div>
    <p>${newBest ? '<span class="new">New best.</span> ' : ''}You reached level ${level}.</p>
    <div class="row">
      <button class="btn" id="menu">Menu</button>
      <button class="btn primary" id="again">Play again</button>
    </div>`
  renderer.el.append(card)
  drawNumber(card.querySelector('canvas')!, score, 6, C.hero)
  card.querySelector<HTMLButtonElement>('#again')!.onclick = startGame
  card.querySelector<HTMLButtonElement>('#menu')!.onclick = () => openSheet()
  ;(card.querySelector('#again') as HTMLButtonElement).focus({ preventScroll: true })
}

/** Plain rules for people new to maze chases. */
function howCard(back: () => void) {
  closeCard()
  card = h('section', 'card how')
  card.innerHTML = `
    <h2>How to play</h2>
    <ul>
      <li><b>${isTouch ? 'Swipe anywhere' : 'Use the arrow keys'}</b> to move. You can swipe before a corner and it turns when it gets there.</li>
      <li><b>Eat every stitch</b> to clear the hoop and move to the next level.</li>
      <li><b>Moths</b> catch you if they touch you. Each one hunts in its own way.</li>
      <li><b>Pearl buttons</b> make the moths timid for a few seconds. Catch them for 200, 400, 800 and 1600.</li>
      <li><b>Bonus items</b> appear under the pen. Grab them for extra points.</li>
      <li><b>Side tunnels</b> take you across the hoop, and moths slow down inside them.</li>
    </ul>
    <div class="row">
      <button class="btn" id="tips-again">Show tips again</button>
      <button class="btn primary" id="back">Got it</button>
    </div>`
  renderer.el.append(card)
  const again = card.querySelector<HTMLButtonElement>('#tips-again')!
  again.onclick = () => {
    tips.reset()
    again.textContent = 'Tips are back on'
    again.disabled = true
  }
  card.querySelector<HTMLButtonElement>('#back')!.onclick = back
}

function startGame() {
  unlockAudio()
  game.difficulty = settings().difficulty
  closeCard()
  closeSheet()
  game.start()
  updateHud(true)
}

// ---------- menu sheet ----------

let sheet: HTMLElement | null = null
const inRun = () => !['title', 'over'].includes(game.phase)

function openSheet() {
  if (sheet) return
  sfxTap()
  const running = inRun()
  if (running) game.paused = true
  flutterOff()
  sheet = h('div', 'sheet')
  const panel = h('section', 'sheet-panel')
  panel.setAttribute('role', 'dialog')
  panel.setAttribute('aria-label', running ? 'Paused' : 'Menu')
  const canVibrate = 'vibrate' in navigator
  panel.innerHTML = `
    <h2>${running ? 'Paused' : 'Menu'}</h2>
    <div class="toggles">
      <label class="toggle"><span>Sound</span><input type="checkbox" id="opt-sound" ${settings().sound ? 'checked' : ''}></label>
      ${canVibrate ? `<label class="toggle"><span>Vibration</span><input type="checkbox" id="opt-haptics" ${settings().haptics ? 'checked' : ''}></label>` : ''}
    </div>
    <div class="choice"><span>Difficulty${running ? '<span class="sub">Applies to your next game</span>' : ''}</span>
      <div class="seg" data-key="difficulty">${seg([['relaxed', 'Relaxed'], ['classic', 'Classic']], settings().difficulty)}</div></div>
    <div class="choice"><span>Theme</span>
      <div class="seg" data-key="theme">${seg([['system', 'Auto'], ['light', 'Light'], ['dark', 'Dark']], settings().theme)}</div></div>
    <button class="btn" id="how-sheet" style="width:100%">How to play</button>
    <button class="btn" id="feedback" style="width:100%">Send feedback</button>
    <div class="install"></div>
    <div class="row">
      ${running ? '<button class="btn" id="quit">End game</button>' : '<a class="btn" href="/">All games</a>'}
      <button class="btn primary" id="resume">${running ? 'Resume' : 'Close'}</button>
    </div>`
  sheet.append(panel)
  document.body.append(sheet)

  const bind = (id: string, key: 'sound' | 'haptics') => {
    const el = panel.querySelector<HTMLInputElement>(`#${id}`)
    if (!el) return
    el.onchange = () => {
      saveSettings({ [key]: el.checked })
      if (key === 'haptics' && el.checked) haptic(15)
    }
  }
  panel.querySelectorAll<HTMLElement>('.seg').forEach((group) => {
    group.addEventListener('click', (e) => {
      const b = (e.target as Element).closest<HTMLButtonElement>('button')
      if (!b) return
      group.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)))
      sfxTap()
      if (group.dataset.key === 'theme') {
        saveSettings({ theme: b.value as ThemePref })
        applyTheme()
      } else {
        saveSettings({ difficulty: b.value as 'relaxed' | 'classic' })
        if (!inRun()) {
          game.difficulty = settings().difficulty
          updateHud(true)
        }
      }
    })
  })
  bind('opt-sound', 'sound')
  bind('opt-haptics', 'haptics')

  panel.querySelector<HTMLButtonElement>('#feedback')!.onclick = () => openFeedback('fabricman')
  const inst = panel.querySelector<HTMLElement>('.install')!
  const renderInstall = () => {
    inst.innerHTML = ''
    if (isStandalone()) return
    if (canInstall()) {
      const b = h('button', 'btn', 'Install these games')
      b.style.width = '100%'
      b.onclick = () => void install()
      inst.append(b)
    } else if (isIOS()) {
      inst.append(h('p', 'hint', 'To install, tap <b>Share</b> then <b>Add to Home Screen</b>. It plays offline after that.'))
    }
  }
  renderInstall()
  onInstallChange(renderInstall)

  panel.querySelector<HTMLButtonElement>('#resume')!.onclick = closeSheet
  panel.querySelector<HTMLButtonElement>('#how-sheet')!.onclick = () => {
    // keep the run paused behind the card; Got it brings back the menu
    const prev = card ? (game.phase === 'over' ? () => overCard(game.score, game.level, false) : titleCard) : null
    sheet?.remove()
    sheet = null
    howCard(() => {
      closeCard()
      if (prev && !inRun()) prev()
      openSheet()
    })
  }
  const quit = panel.querySelector<HTMLButtonElement>('#quit')
  if (quit) {
    quit.onclick = () => {
      closeSheet()
      endRun()
    }
  }
  sheet.addEventListener('pointerdown', (e) => {
    if (e.target === sheet) closeSheet()
  })
  panel.querySelector<HTMLButtonElement>('#resume')!.focus({ preventScroll: true })
}

function seg(opts: [string, string][], value: string) {
  return opts.map(([v, label]) => `<button type="button" value="${v}" aria-pressed="${v === value}">${label}</button>`).join('')
}

function closeSheet() {
  if (!sheet) return
  sheet.remove()
  sheet = null
  if (game.paused) {
    game.paused = false
    if (game.frightT > 0) flutterOn()
  }
}

function endRun() {
  flutterOff()
  saveBest()
  game.toTitle()
  showBanner(null)
  titleCard()
  updateHud(true)
  void keepAwake(false)
  updateIfIdle()
}

function saveBest() {
  storeBest(game.difficulty, game.score)
}

menuBtn.addEventListener('click', () => (sheet ? closeSheet() : openSheet()))

// ---------- game events ----------

function onEvent(e: GameEvent) {
  switch (e.type) {
    case 'start':
      sfxStart()
      void keepAwake(true)
      tips.runStarted(isTouch)
      break
    case 'pellet':
      sfxPellet()
      break
    case 'power':
      sfxPower()
      haptic(12)
      if (game.frightT > 0) flutterOn()
      tips.show('button')
      break
    case 'frightEnd':
      flutterOff()
      break
    case 'eatMoth':
      sfxEatMoth(e.combo)
      haptic(22)
      tips.show('combo')
      break
    case 'bonusEat':
      sfxBonus()
      haptic(14)
      break
    case 'death':
      flutterOff()
      sfxDeath()
      haptic([30, 50, 70])
      saveBest()
      break
    case 'clear':
      flutterOff()
      sfxClear()
      haptic([12, 40, 12])
      tips.show('clear')
      break
    case 'extraLife':
      sfxExtraLife()
      haptic([10, 30, 10])
      tips.show('extra')
      break
    case 'over': {
      const newBest = e.score > bestFor(game.difficulty) && e.score > 0
      saveBest()
      overCard(e.score, e.level, newBest)
      void keepAwake(false)
      updateIfIdle()
      break
    }
    case 'lifeLost':
      tips.show('tunnel')
      break
    case 'bonusShow':
      tips.show('bonus')
      break
    case 'levelStart':
      break
  }
}

// ---------- loop ----------

let last = performance.now()
let acc = 0
let lastPhase = game.phase

function frame(now: number) {
  const dt = Math.min(0.1, (now - last) / 1000)
  last = now
  if (!game.paused) {
    acc += dt
    let steps = 0
    while (acc >= STEP && steps++ < 8) {
      game.tick(STEP)
      for (const e of game.drain()) onEvent(e)
      acc -= STEP
    }
    if (steps >= 8) acc = 0
  }
  if (game.phase !== lastPhase) {
    lastPhase = game.phase
    if (game.phase === 'ready') showBanner('Ready?', game.level > 1 && game.phaseLeft > 1.7 ? `Level ${game.level}` : undefined)
    else showBanner(null)
  }
  if (game.phase === 'play' && game.frightT > 0 && game.frightT < game.spec.blink) tips.show('blink')
  if (game.phase === 'play' && game.phaseT > 0.1) tips.playing()
  renderer.draw(game, game.paused ? 1 : Math.min(1, acc / STEP))
  updateHud()
  requestAnimationFrame(frame)
}

// ---------- theme ----------

const darkMq = matchMedia('(prefers-color-scheme: dark)')
let theme: Theme | null = null

function applyTheme() {
  const pref = settings().theme
  const t: Theme = pref === 'system' ? (darkMq.matches ? 'dark' : 'light') : pref
  if (t === theme) return
  const first = theme === null
  theme = t
  document.documentElement.dataset.theme = t
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'dark' ? '#47362a' : '#e1ddd0')
  applyPalette(t)
  if (first) return
  renderer.redraw()
  mini = null
  fitBoard()
  updateHud(true)
}
darkMq.addEventListener('change', applyTheme)

// ---------- layout ----------

function fitBoard() {
  const r = stage.getBoundingClientRect()
  if (renderer.fit(r.width, r.height)) {
    if (!banner.hidden && game.phase === 'ready') showBanner('Ready?')
    mini = null
    updateHud(true)
  }
}

new ResizeObserver(fitBoard).observe(stage)
window.addEventListener('resize', fitBoard)

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    if (inRun()) openSheet()
    suspendAudio()
  }
})

// boot
applyTheme()
if (import.meta.env.DEV) Object.assign(window, { game })
fitBoard()
titleCard()
updateHud(true)
requestAnimationFrame((t) => {
  last = t
  requestAnimationFrame(frame)
})
setupPWA(() => inRun())
