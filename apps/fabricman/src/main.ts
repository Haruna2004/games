import { AWAY_MS, COUNT_MS, WAIT_MS } from '../../../kit/shared/hold'
import { placeInLine } from '../../../kit/shared/watch'
import './styles.css'
import { openFeedback } from '@kit/ui/feedback'
import { Game, PENALTIES, STEP, type GameEvent } from './game/game'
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
import { Online } from './net/online'
import type { RoomInfo, Seat } from './net/protocol'
import { detectDisplay, detectPlatform, initAnalytics, track } from '@kit/lib/analytics'
import { getProfile } from '@kit/lib/profile'
import { connectGroup, forgetGroup, gameUrl, rememberGroup, type GroupConnection } from '@kit/net/group'
import type { OnlineGameId } from '@kit/shared/games'
import { CODE_LENGTH, normalizeCode, randomCode } from '@kit/shared/rooms'

const game = new Game()
/** Set while in an online room; its `view` is drawn instead of `game`. */
let online: Online | null = null
/** The friends behind that room, who may pick another game. */
let group: GroupConnection | null = null
const ROOM_KEY = 'fabricman:room' // per tab: a refresh brings you back to the room
// Dev only: ?versus plays two heroes on one keyboard (arrows vs WASD), no network.
const devVersus = import.meta.env.DEV && new URLSearchParams(location.search).has('versus')
const debug = import.meta.env.DEV || new URLSearchParams(location.search).has('debug')
// Invite links: /fabricman/?room=CODE joins that room straight away.
const linkRoom = (() => {
  const raw = new URLSearchParams(location.search).get('room')
  if (raw === null) {
    try {
      return normalizeCode(sessionStorage.getItem(ROOM_KEY) ?? '')
    } catch {
      return null
    }
  }
  history.replaceState(null, '', location.pathname + location.hash)
  return normalizeCode(raw)
})()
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

function steer(d: Dir, who = 0) {
  if (online) return online.steer(d)
  if (game.phase === 'title' || game.phase === 'over') return
  game.steer(d, who)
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
    if (!sheet) steer(KEYS[e.code], devVersus && e.code.startsWith('Key') ? 1 : 0)
    return
  }
  if (e.code === 'Escape' || e.code === 'KeyP') {
    if (sheet) closeSheet()
    else openSheet()
    return
  }
  if ((e.code === 'Enter' || e.code === 'Space') && !sheet && !online && (game.phase === 'title' || game.phase === 'over')) {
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

let shownRival = -1
let shownRivalLives = -1

function updateHud(force = false) {
  if (online) return updateOnlineHud(force)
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

/** Online: you on the left in red, your friend on the right in green, lives on the shelf. */
function updateOnlineHud(force: boolean) {
  const v = online!.view
  const me = online!.you
  const you = v.players[me]
  const them = v.players[me === 0 ? 1 : 0]
  if (!you || !them) return
  if (force) {
    scoreBox.querySelector('.label')!.textContent = online!.watching ? seatName(me) : 'You'
    bestBox.querySelector('.label')!.textContent = friendName()
    const line = online!.room?.watchers ?? []
    levelEl.textContent = online!.watching ? `Watching. ${placeInLine(line.findIndex((w) => w.seat === online!.watch))}` : line.length ? `${line.length} watching` : `Room ${online!.code}`
  }
  if (force || you.score !== shownScore) {
    shownScore = you.score
    drawNumber(scoreCv, you.score, 4.2, C.hero)
  }
  if (force || them.score !== shownRival) {
    shownRival = them.score
    drawNumber(bestCv, them.score, 4.2, C.rival)
  }
  if (force || you.lives !== shownLives || them.lives !== shownRivalLives) {
    shownLives = you.lives
    shownRivalLives = them.lives
    const dpr = Math.min(3, window.devicePixelRatio || 1)
    const t = 15
    if (!mini || mini.ts !== Math.round(t * dpr)) mini = makeSprites(Math.round(t * dpr))
    paintRow(livesCv, Array.from({ length: Math.max(0, you.lives) }, () => mini!.hero[1][2]), false)
    paintRow(itemsCv, Array.from({ length: Math.max(0, them.lives) }, () => mini!.rival[3][2]), true)
  }
}

/** Your friend's name. Set as text, or through `esc` in markup. */
const seatName = (seat: Seat) => online?.room?.seats[seat]?.name || 'Friend'
const friendName = () => seatName(online?.you === 0 ? 1 : 0)
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)

function paintRow(cv: HTMLCanvasElement, imgs: HTMLCanvasElement[], rightAlign: boolean) {
  const dpr = Math.min(3, window.devicePixelRatio || 1)
  const t = 15 // css px per mini tile
  const step = t * 1.45 * dpr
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

function resetHudLabels() {
  scoreBox.querySelector('.label')!.textContent = 'Score'
  bestBox.querySelector('.label')!.textContent = 'Best'
  shownRival = shownRivalLives = -1
}

function drawShelf(spare: number) {
  const dpr = Math.min(3, window.devicePixelRatio || 1)
  const t = 15 // css px per mini tile
  if (!mini || mini.ts !== Math.round(t * dpr)) mini = makeSprites(Math.round(t * dpr))
  const paint = paintRow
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
    <button class="btn" id="friend">Play a friend</button>
    <p class="fine">${isTouch ? 'Swipe anywhere to move' : 'Arrow keys or WASD to move. P to pause'}</p>
    <button class="btn quiet" id="how">How to play</button>
    <a class="btn quiet" href="/">All games</a>`
  renderer.el.append(card)
  card.querySelector<HTMLButtonElement>('#play')!.onclick = startGame
  card.querySelector<HTMLButtonElement>('#friend')!.onclick = friendCard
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
      <li><b>Play a friend</b> shares one hoop between two phones. Eat a button and you can catch your friend too. Getting caught costs a life and some points.</li>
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

// ---------- online: play a friend ----------

/** Make a room or join one with a code. */
function friendCard() {
  sfxTap()
  closeCard()
  card = h('section', 'card friend')
  card.innerHTML = `
    <h2>Play a friend</h2>
    <p>Share the hoop with one friend. Race for stitches, and when you eat a button you can catch them too.</p>
    <div class="choice"><span>Getting caught<span class="sub">Points you lose</span></span>
      <div class="seg" id="penalty">${seg(PENALTIES.map((n) => [String(n), String(n)]), String(settings().penalty))}</div></div>
    <button class="btn primary" id="create">Create a room</button>
    <form class="join" id="join">
      <input id="code" inputmode="text" autocapitalize="characters" autocomplete="off" spellcheck="false" maxlength="${CODE_LENGTH + 1}" placeholder="Room code" aria-label="Room code">
      <button class="btn" type="submit">Join</button>
    </form>
    <p class="fine err" id="err" hidden></p>
    <button class="btn quiet" id="back">Back</button>`
  renderer.el.append(card)
  const segEl = card.querySelector<HTMLElement>('#penalty')!
  segEl.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('button')
    if (!b) return
    segEl.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)))
    sfxTap()
    saveSettings({ penalty: Number(b.value) })
  })
  card.querySelector<HTMLButtonElement>('#create')!.onclick = () => {
    track('room_create')
    joinRoom(randomCode())
  }
  const input = card.querySelector<HTMLInputElement>('#code')!
  card.querySelector<HTMLFormElement>('#join')!.onsubmit = (e) => {
    e.preventDefault()
    const code = normalizeCode(input.value)
    const err = card!.querySelector<HTMLElement>('#err')!
    if (!code) {
      err.textContent = `Room codes are ${CODE_LENGTH} letters and numbers.`
      err.hidden = false
      return
    }
    joinRoom(code)
  }
  card.querySelector<HTMLButtonElement>('#back')!.onclick = titleCard
}

function joinRoom(code: string) {
  unlockAudio()
  closeCard()
  closeSheet()
  online?.close(true)
  group?.close()
  game.toTitle()
  showBanner(null)
  rememberGroup(code)
  try {
    sessionStorage.setItem(ROOM_KEY, code)
  } catch {
    // storage blocked: only a refresh would lose the room
  }
  let moving = false
  const follow = (to: OnlineGameId) => {
    if (to === 'fabricman' || moving) return
    moving = true
    location.replace(gameUrl(to, code))
  }
  group = connectGroup(code, 'fabricman', { onState: (g) => g.game && follow(g.game), onGo: follow, onFull: () => {}, onGone: () => {}, onMoved: (to) => location.replace(gameUrl('fabricman', to)) })
  const { clientId, name } = getProfile()
  online = new Online(code, { clientId, name }, { penalty: settings().penalty, difficulty: settings().difficulty }, {
    room: onRoom,
    event: onlineEvent,
    error: (code, message) => {
      // the group itself is still yours
      leaveRoom(message, code === 'full' || code === 'elsewhere')
    },
    status: () => roomUi(),
  })
  updateHud(true)
  roomUi()
}

function leaveRoom(notice?: string, keepGroup = false) {
  online?.close(true)
  online = null
  lastRoom = null
  played = null
  roomCardKey = ''
  group?.close() // your place in it is kept
  if (!keepGroup) forgetGroup()
  group = null
  try {
    sessionStorage.removeItem(ROOM_KEY)
  } catch {
    // storage blocked
  }
  flutterOff()
  showBanner(null)
  resetHudLabels()
  game.toTitle()
  titleCard()
  if (notice) card!.querySelector('p')!.textContent = notice
  updateHud(true)
  void keepAwake(false)
  updateIfIdle()
}

let lastRoom: RoomInfo | null = null
function onRoom(room: RoomInfo) {
  const was = lastRoom?.status
  lastRoom = room
  // one of the two reports each round; a refresh mid-round isn't a new one
  if (online?.you === 0 && !online.watching && was && was !== room.status) {
    if (room.status === 'playing') {
      runAt = Date.now()
      track('game_start', { mode: 'online' })
    } else if (was === 'playing' && room.result?.reason === 'stopped') track('game_abandon', { mode: 'online', moves: 0 })
    else if (was === 'playing' && room.result) {
      const { winner, reason } = room.result
      track('game_end', { mode: 'online', outcome: winner === null ? 'draw' : winner === 0 ? 'win' : 'loss', reason: reason === 'forfeit' ? 'forfeit' : 'count', moves: 0, durationSec: (Date.now() - runAt) / 1000 })
    }
  }
  if (room.status === 'playing' && was !== 'playing') {
    played = [seatName(0), seatName(1)]
    playedAs = online?.watching ? null : online!.you
    void keepAwake(true)
    sfxStart()
  }
  if (room.status !== 'playing') {
    flutterOff()
    void keepAwake(false)
  }
  roomUi()
  updateHud(true)
}

/** Who the round was between, and your part in it: seats can change hands while the result is up. */
let played: [string, string] | null = null
let playedAs: Seat | null = null

/** The card for the room's state: waiting for a friend, or the round's result. */
let roomCardKey = ''
let holdId = ''
let holdSeen = 0 // by this device's clock
let quietTill = 0 // "Keep waiting"
function roomUi() {
  if (!online) return
  const room = online.room
  const me = online.you
  const them = (me === 0 ? 1 : 0) as Seat
  let key = 'none'
  const hold = room?.status === 'playing' ? room.hold : null
  const ask = room?.status === 'playing' ? room.ask : null
  const id = hold ? `${hold.why}${hold.at}${hold.goAt ?? ''}` : ask ? `ask${ask.at}` : ''
  if (id !== holdId) {
    holdId = id
    holdSeen = Date.now()
    quietTill = 0
  }
  const since = Date.now() - holdSeen
  if (hold?.why === 'pause') key = hold.goAt ? `count:${Math.max(1, Math.ceil((COUNT_MS - since) / 1000))}` : 'paused'
  else if (hold && hold.seat !== me && since >= AWAY_MS && Date.now() >= quietTill && !online.watching) key = 'away'
  else if (online.watching) key = 'none'
  else if (ask && ask.from !== me) key = 'ask'
  if (hold || ask) {
    // see above
  } else if (!room) key = `connecting:${online.status}`
  else if (room.status === 'waiting') key = `waiting:${!!room.seats[them]}:${online.status}`
  else if (room.status === 'over') key = `over:${room.tally}:${room.rematch}:${!!room.seats[them]}:${room.seats[them]?.connected}:${room.out}:${room.watchers.map((w) => w.seat)}:${online.watch}`
  if (key === roomCardKey && card) return
  roomCardKey = key
  if (key === 'none') {
    closeCard()
    return
  }
  closeCard()
  card = h('section', 'card room')
  if (hold || ask) {
    const friend = esc(friendName())
    const [title, text, no, yes] =
      key === 'away'
        ? [`${friend} is away`, 'The game is on hold. If you end it, nobody loses.', 'End game', 'Keep waiting']
        : key === 'ask'
          ? [`${friend} wants a pause`, 'The game will wait for you both.', 'Not now', 'Pause']
          : key === 'paused'
            ? ['Paused', 'The game waits while one of you stays here.', '', 'Resume']
            : [key.slice(6), 'Get ready', '', '']
    card.innerHTML = `<h2>${title}</h2><p>${text}</p>${yes ? `<div class="row">${no ? `<button class="btn" id="no">${no}</button>` : ''}<button class="btn primary" id="yes">${yes}</button></div>` : ''}`
    renderer.el.append(card)
    const tap = (id: string, run: () => void) => {
      const b = card!.querySelector<HTMLButtonElement>(id)
      if (b) b.onclick = () => (sfxTap(), run())
    }
    tap('#no', () => online?.hold(key === 'away' ? 'end' : 'no'))
    tap('#yes', () => {
      if (key !== 'away') return online?.hold(key === 'ask' ? 'yes' : 'resume')
      quietTill = Date.now() + WAIT_MS
      roomUi()
    })
    return
  }
  if (!room || room.status === 'waiting') {
    const link = `${location.origin}/fabricman/?room=${online.code}`
    const canShare = 'share' in navigator
    card.innerHTML = `
      <h2>${!room ? 'Connecting…' : 'Waiting for your friend'}</h2>
      <p>Send them this link, or the code below. The game starts as soon as they join.</p>
      <div class="code" aria-label="Room code">${online.code.split('').map((c) => `<span>${c}</span>`).join('')}</div>
      <button class="btn primary" id="share">${canShare ? 'Share link' : 'Copy link'}</button>
      <p class="fine">Getting caught costs ${room?.penalty ?? settings().penalty} points.</p>
      <div class="row">
        <button class="btn" id="leave">Leave</button>
        <a class="btn" href="/">All games</a>
      </div>`
    renderer.el.append(card)
    const share = card.querySelector<HTMLButtonElement>('#share')!
    share.onclick = async () => {
      sfxTap()
      const text = 'Play Fabricman with me'
      try {
        if (canShare) await navigator.share({ title: 'Fabricman', text, url: link })
        else {
          await navigator.clipboard.writeText(link)
          share.textContent = 'Link copied'
        }
      } catch {
        // share sheet dismissed
      }
    }
  } else {
    const v = online.view
    const mine = v.players[me]?.score ?? 0
    const theirs = v.players[them]?.score ?? 0
    const r = room.result
    const gone = !room.seats[them]?.connected
    const friend = esc(friendName())
    const meThen = played ? playedAs : online.watching ? null : me
    const line = room.watchers
    const place = line.findIndex((w) => w.seat === online!.watch)
    const mineOut = online.watching ? -1 : room.out.indexOf(me)
    const coming = room.out.length ? esc(line[0]?.name ?? '') : ''
    const next = online.watching
      ? place < room.out.length ? "You're up next." : `${placeInLine(place - room.out.length)}.`
      : mineOut >= 0 ? `${esc(line[mineOut].name)} plays next. You're back in line.`
        : coming ? `${coming} plays next. ${room.rematch[me] ? '' : 'Tap Rematch to stay.'}` : ''
    const winner = r?.winner === null || r?.winner === undefined ? '' : esc(played?.[r.winner] || seatName(r.winner))
    const title = r?.reason === 'stopped' ? 'Game ended' : r?.reason === 'forfeit'
      ? r.winner === meThen ? 'You win' : meThen === null ? `${winner} wins` : 'Forfeited'
      : r?.winner === null ? "It's a draw" : r?.winner === meThen ? 'You win!' : `${winner} wins`
    const [w0, w1, draws] = room.tally
    const tally = `${me === 0 ? w0 : w1} – ${me === 0 ? w1 : w0}${draws ? `, ${draws} ${draws === 1 ? 'draw' : 'draws'}` : ''}`
    const sub = next ? next : gone
      ? 'Your friend left.'
      : room.rematch[me]
        ? `Waiting for ${friend}…`
        : room.rematch[them]
          ? `${friend} wants a rematch.`
          : r?.reason === 'forfeit' && r.winner === me
            ? `${friend} dropped out.`
            : 'Fancy another?'
    card.innerHTML = `
      <h2>${title}</h2>
      <div class="vs-scores"><span class="you">${mine}</span><span class="dash">–</span><span class="them">${theirs}</span></div>
      <p><b>Score ${tally}</b> · ${sub}</p>
      <div class="row">
        <button class="btn" id="leave">Leave</button>
        ${online.watching || mineOut >= 0 ? '' : `<button class="btn primary" id="rematch" ${room.rematch[me] || gone ? 'disabled' : ''}>${room.rematch[me] ? 'Waiting…' : 'Rematch'}</button>`}
      </div>
      <a class="btn quiet" href="/">All games</a>`
    renderer.el.append(card)
    const again = card.querySelector<HTMLButtonElement>('#rematch')
    if (again) again.onclick = () => {
      sfxTap()
      online?.rematch()
    }
  }
  card.querySelector<HTMLButtonElement>('#leave')!.onclick = () => leaveRoom()
}

function onlineEvent(e: GameEvent, mine: boolean) {
  switch (e.type) {
    case 'pellet':
      if (mine) sfxPellet()
      break
    case 'power':
      sfxPower()
      if (mine) haptic(12)
      flutterOn()
      break
    case 'frightEnd':
      flutterOff()
      break
    case 'eatMoth':
      if (mine) {
        sfxEatMoth(e.combo)
        haptic(22)
      }
      break
    case 'caught':
      if (e.who === online!.you && !online!.watching) {
        sfxEatMoth(3)
        haptic([20, 30, 20])
      }
      break
    case 'death':
      if (mine) {
        sfxDeath()
        haptic([30, 50, 70])
      }
      break
    case 'bonusEat':
      if (mine) sfxBonus()
      break
    case 'clear':
      flutterOff()
      sfxClear()
      break
    case 'roundOver':
      flutterOff()
      break
  }
}

let runAt = 0 // when this run or round began
function startGame() {
  if (online) leaveRoom()
  resetHudLabels()
  unlockAudio()
  game.difficulty = settings().difficulty
  game.mode = devVersus ? 'versus' : 'solo'
  closeCard()
  closeSheet()
  game.start()
  updateHud(true)
  runAt = Date.now()
  track('game_start', { mode: 'solo' })
}

// ---------- menu sheet ----------

let sheet: HTMLElement | null = null
const inRun = () => !['title', 'over'].includes(game.phase)

function openSheet() {
  if (sheet) return
  sfxTap()
  const running = !online && inRun() // an online round needs both to agree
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
      ${running ? '<button class="btn" id="quit">End game</button>' : ''}
      ${online?.room?.status === 'playing' && !online.watching && !online.room.hold ? `<button class="btn" id="ask-pause" ${online.room.ask?.from === online.you ? 'disabled>Asked…' : '>Pause'}</button>` : ''}
      ${online ? '<button class="btn" id="leave-room">Leave game</button>' : running ? '' : '<a class="btn" href="/">All games</a>'}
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
    const prev = online ? () => roomUi() : card ? (game.phase === 'over' ? () => overCard(game.score, game.level, false) : titleCard) : null
    sheet?.remove()
    sheet = null
    howCard(() => {
      closeCard()
      roomCardKey = ''
      if (prev && (online || !inRun())) prev()
      openSheet()
    })
  }
  const askBtn = panel.querySelector<HTMLButtonElement>('#ask-pause')
  if (askBtn)
    askBtn.onclick = () => {
      online?.hold('ask')
      closeSheet()
    }
  const leaveBtn = panel.querySelector<HTMLButtonElement>('#leave-room')
  if (leaveBtn) {
    leaveBtn.onclick = () => {
      closeSheet()
      leaveRoom()
    }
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
  track('game_abandon', { mode: 'solo', moves: 0 })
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
  if (game.versus) return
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
      track('game_end', { mode: 'solo', outcome: 'done', moves: 0, durationSec: (Date.now() - runAt) / 1000 })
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
    case 'caught':
    case 'respawn':
      break
    case 'roundOver': {
      flutterOff()
      const [a, b] = e.scores
      showBanner(e.winner === null ? 'Draw' : e.winner === 0 ? 'Red wins' : 'Green wins', `${a} – ${b}`)
      void keepAwake(false)
      break
    }
  }
}

// ---------- loop ----------

let last = performance.now()
let acc = 0
let lastPhase = game.phase

let onlinePhase = ''
let onlineBanner = ''

function onlineFrame(dt: number) {
  const o = online!
  o.frame(dt)
  const v = o.view
  const hold = o.room?.hold
  if (hold || o.room?.ask) roomUi() // its card counts and comes back by itself
  // banner: our own connection first, then a friend who dropped, then Ready?
  let text = ''
  let small = ''
  if (o.status !== 'open' && o.room) text = 'Reconnecting…'
  else if (hold) {
    if (!card) {
      text = 'Hold on'
      small = `Waiting for ${esc(friendName())}`
    }
  } else if (v.phase === 'ready' && o.room?.status === 'playing') text = 'Ready?'
  const key = `${text}|${small}`
  if (key !== onlineBanner || v.phase !== onlinePhase) {
    onlineBanner = key
    onlinePhase = v.phase
    showBanner(text || null, small || undefined)
  }
  if (v.phase === 'play' && v.frightT <= 0) flutterOff()
  renderer.draw(v, 1)
  updateHud()
}

function frame(now: number) {
  const dt = Math.min(0.1, (now - last) / 1000)
  last = now
  if (online) {
    onlineFrame(dt)
    requestAnimationFrame(frame)
    return
  }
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
    else if (!(game.versus && game.phase === 'over')) showBanner(null) // keep the versus result up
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
    if (inRun() && !online) openSheet()
    suspendAudio()
  } else online?.reconnectNow()
})
window.addEventListener('online', () => online?.reconnectNow())

// boot
applyTheme()
initAnalytics('fabricman')
track('app_open', { platform: detectPlatform(), display: detectDisplay(), theme: document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light', mode: 'solo' })
if (debug) {
  Object.assign(window, { game, net: () => online })
}
fitBoard()
titleCard()
updateHud(true)
if (linkRoom) joinRoom(linkRoom)
requestAnimationFrame((t) => {
  last = t
  requestAnimationFrame(frame)
})
setupPWA(() => inRun() || (online?.room?.status === 'playing' && !online.watching))
