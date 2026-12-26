// The hub: a quilt of games, and the place a group of friends meets. Plain DOM, so it opens fast.
import { registerSW } from 'virtual:pwa-register'
import '@kit/styles/fonts.css'
import '@kit/styles/base.css'
import '@kit/styles/controls.css'
import '@kit/ui/Sheet.css'
import './hub.css'
import { discardQueued, initAnalytics, track } from '@kit/lib/analytics'
import { setupBeacon } from '@kit/lib/beacon'
import { getProfile, updateProfile, type ThemePref } from '@kit/lib/profile'
import { connectGroup, forgetGroup, gameUrl, groupLink, rememberGroup, rememberedGroup, type GroupConnection } from '@kit/net/group'
import { GAMES, GAME_IDS, isOnlineGame, seatsLabel, type GameId, type GameInfo } from '@kit/shared/games'
import type { GroupState } from '@kit/shared/group'
import { CODE_LENGTH, NAME_MAX, cleanName, normalizeCode, randomCode } from '@kit/shared/rooms'
import { h } from '@kit/lib/dom'
import { openFeedback } from '@kit/ui/feedback'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const friends = $('friends')
const quilt = $('quilt')
const LAST_KEY = 'games:last'

// ---------- group ----------

let code: string | null = null
let conn: GroupConnection | null = null
let group: GroupState | null = null
let you = 0
let linked = false

function joinGroup(c: string) {
  code = c
  group = null
  rememberGroup(c)
  conn = connectGroup(c, 'hub', {
    onState(g, me) {
      group = g
      you = me
      render()
    },
    onGo: (game) => open(game),
    onFull() {
      leaveGroup()
      toast('That group is full')
    },
    onLink(open) {
      linked = open
      if (!open) render()
    },
  })
  render()
}

function leaveGroup() {
  conn?.leave()
  conn = null
  code = group = null
  forgetGroup()
  render()
}

const here = () => group?.members.filter((m) => m.at).length ?? 0
const seated = (g: GameId) => group?.members.filter((m) => m.at === g).length ?? 0
/** Friends are in a game right now and you're not. */
const inGame = () => (group?.game && seated(group.game) > 0 ? group.game : null)

async function share() {
  if (!code) return
  const url = groupLink(code)
  if (navigator.share) {
    try {
      return await navigator.share({ title: 'Fabric Games', text: `Come play with me. Code ${code}`, url })
    } catch (e) {
      if ((e as Error).name === 'AbortError') return
    }
  }
  try {
    await navigator.clipboard.writeText(url)
    toast('Link copied')
  } catch {
    toast(url)
  }
}

// ---------- moving to a game ----------

let leaving = false
function open(game: GameId) {
  if (leaving) return
  leaving = true
  try {
    localStorage.setItem(LAST_KEY, game)
  } catch {
    // storage blocked: the quilt just keeps its order
  }
  const patch = document.querySelector<HTMLElement>(`[data-game="${game}"]`)
  if (patch) patch.style.setProperty('view-transition-name', 'patch') // it grows into the game
  location.assign(code && isOnlineGame(game) ? gameUrl(game, code) : `/${game}/`)
}

/** Why the group can't play this one right now, or null. */
function blocked(game: GameId): string | null {
  if (!code || !isOnlineGame(game)) return null
  if (!group || !linked) return navigator.onLine ? 'Connecting…' : "You're offline"
  const now = inGame()
  if (now === game) return seated(game) >= GAMES[game].seats.max ? 'Full right now' : null
  if (now && group.playing) return `Friends are mid-game in ${GAMES[now].name}`
  if (here() > GAMES[game].seats.max) return `Only ${seatsLabel(game)}`
  return null
}

function choose(game: GameId) {
  if (!code || !isOnlineGame(game)) return open(game)
  const why = blocked(game)
  if (why) return toast(why)
  if (inGame() === game) return open(game) // catch up with them
  conn?.pick(game) // the server sends everyone, you included
}

// ---------- drawing ----------

function renderFriends() {
  if (!code) {
    const input = h('input', {
      class: 'text-input is-code', placeholder: 'K7Q2MX', ariaLabel: "Friend's code", autocomplete: 'off', autocapitalize: 'characters', spellcheck: false, enterKeyHint: 'go',
      oninput: () => {
        input.value = input.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LENGTH)
        join.disabled = !normalizeCode(input.value)
      },
    })
    const join = h('button', { class: 'btn', type: 'submit', disabled: true }, 'Join')
    friends.replaceChildren(
      h('h2', {}, 'Play with friends'),
      h('p', { class: 'sheet-text' }, 'Stay together from game to game'),
      h('button', { class: 'btn is-primary is-wide', type: 'button', onclick: () => (track('room_create'), joinGroup(randomCode())) }, 'Start a group'),
      h('form', {
        class: 'join',
        onsubmit: (e: Event) => {
          e.preventDefault()
          const c = normalizeCode(input.value)
          if (c) joinGroup(c)
        },
      }, input, join),
    )
    return
  }

  const now = inGame()
  const status = !group || !linked
    ? navigator.onLine ? 'Connecting…' : "You're offline"
    : now ? `${GAMES[now].name} is on`
    : here() < 2 ? 'Waiting for friends' : 'Everyone here? Pick a game'
  friends.replaceChildren(
    h('h2', {}, status),
    h('div', { class: 'room-code', ariaLabel: `Code ${code.split('').join(' ')}` }, ...code.split('').map((ch) => h('span', { class: 'room-char' }, ch))),
    h('ul', { class: 'people' }, ...(group?.members ?? []).map((m) =>
      h('li', { class: m.at ? '' : 'is-away' },
        h('span', { class: 'person' }, m.id === you ? `${m.name} (you)` : m.name),
        h('span', { class: 'where' }, !m.at ? 'Away' : m.at === 'hub' ? '' : `In ${GAMES[m.at].name}`),
        h('strong', {}, m.wins === 1 ? '1 win' : `${m.wins} wins`),
      ))),
    h('div', { class: 'btn-row' },
      h('button', { class: `btn${here() < 2 ? ' is-primary' : ''}`, type: 'button', onclick: share }, 'Share link'),
      now && !blocked(now) ? h('button', { class: 'btn is-primary', type: 'button', onclick: () => open(now) }, `Join ${GAMES[now].name}`) : null,
    ),
    h('button', { class: 'link-btn', type: 'button', onclick: leaveGroup }, 'Leave group'),
  )
}

/** Last played goes first, on the big patch. */
const order = (() => {
  let last: string | null = null
  try {
    last = localStorage.getItem(LAST_KEY)
  } catch {
    // storage blocked
  }
  return [...GAME_IDS].sort((a, b) => Number(b === last) - Number(a === last))
})()

const patches = new Map(order.map((g) => {
  const note = h('span', { class: 'patch-note' })
  const el = h('a', {
    class: 'patch', href: `/${g}/`,
    onclick: (e: MouseEvent) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey) return
      e.preventDefault()
      choose(g)
    },
  },
    h('img', { src: `/hub/${g}.webp`, alt: '', width: 480, height: 360, draggable: false }),
    h('span', { class: 'patch-label' }, h('strong', {}, GAMES[g].name), note),
  )
  el.dataset.game = g
  return [g, { el, note }] as const
}))
quilt.append(
  ...[...patches.values()].map((p) => p.el),
  // the last patch isn't sewn yet: chalk on bare linen
  h('button', { class: 'patch is-ask', type: 'button', onclick: () => openFeedback(null) }, h('span', { class: 'patch-label' }, h('strong', {}, 'Ask for a game'), h('span', { class: 'patch-note' }, 'Or send feedback'))),
)

function render() {
  renderFriends()
  for (const [g, { el, note }] of patches) {
    const why = blocked(g)
    note.textContent = why ?? ((GAMES[g] as GameInfo).solo && !code ? `Solo or ${seatsLabel(g)}` : seatsLabel(g))
    el.classList.toggle('is-off', !!why)
    el.setAttribute('aria-disabled', String(!!why))
  }
}

let toastTimer: ReturnType<typeof setTimeout> | undefined
function toast(text: string) {
  const t = $('toast')
  t.textContent = text
  t.hidden = false
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => (t.hidden = true), 2200)
}

// ---------- name, theme, sound ----------

const darkMq = matchMedia('(prefers-color-scheme: dark)')
function applyTheme() {
  const pref = getProfile().theme
  document.documentElement.dataset.theme = pref === 'system' ? (darkMq.matches ? 'dark' : 'light') : pref
  const page = getComputedStyle(document.documentElement).getPropertyValue('--page').trim()
  if (page) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', page)
}
darkMq.addEventListener('change', applyTheme)

const settings = $<HTMLDialogElement>('settings')
function drawSettings() {
  const p = getProfile()
  const name = h('input', {
    class: 'text-input', value: p.name, maxLength: NAME_MAX, autocomplete: 'off', spellcheck: false, enterKeyHint: 'done', id: 'your-name',
    onchange: () => {
      const n = cleanName(name.value)
      if (n) {
        updateProfile({ name: n })
        conn?.rename(n)
      }
      name.value = getProfile().name
    },
  })
  const sound = h('button', {
    type: 'button', role: 'switch', class: `switch${p.sound ? ' is-on' : ''}`, ariaChecked: String(p.sound), ariaLabel: 'Sound',
    onclick: () => {
      updateProfile({ sound: !getProfile().sound })
      drawSettings()
    },
  }, h('span', { class: 'switch-knob' }))
  const stats = h('button', {
    type: 'button', role: 'switch', class: `switch${p.analytics ? ' is-on' : ''}`, ariaChecked: String(p.analytics), ariaLabel: 'Share anonymous usage stats',
    onclick: () => {
      updateProfile({ analytics: !getProfile().analytics })
      if (!getProfile().analytics) discardQueued()
      drawSettings()
    },
  }, h('span', { class: 'switch-knob' }))
  settings.replaceChildren(
    h('h2', {}, 'You'),
    h('label', { class: 'field' }, h('span', { class: 'section-title' }, 'Your name'), name),
    h('div', { class: 'row' }, h('span', { class: 'row-label' }, 'Sound'), sound),
    h('div', { class: 'segmented', role: 'radiogroup', ariaLabel: 'Theme' }, ...(['light', 'dark', 'system'] as ThemePref[]).map((t) =>
      h('button', {
        type: 'button', role: 'radio', ariaChecked: String(p.theme === t), class: `seg${p.theme === t ? ' is-on' : ''}`,
        onclick: () => {
          updateProfile({ theme: t })
          applyTheme()
          drawSettings()
        },
      }, t[0].toUpperCase() + t.slice(1)))),
    h('div', { class: 'row' }, h('span', { class: 'row-label' }, 'Share anonymous usage stats'), stats),
    h('p', { class: 'field-note' }, 'Used in every game. Saved on this device only.'),
    h('button', { type: 'button', class: 'btn is-primary is-wide', onclick: () => settings.close() }, 'Done'),
  )
}
$('open-settings').onclick = () => {
  drawSettings()
  settings.showModal()
}
settings.addEventListener('click', (e) => e.target === settings && settings.close())

// ---------- start ----------

applyTheme()
const raw = new URLSearchParams(location.search).get('room')
const invited = raw === null ? null : normalizeCode(raw)
if (raw !== null) {
  history.replaceState(null, '', '/') // so it isn't shared by accident
  if (!invited) toast("That link doesn't look right")
}
const start = invited ?? rememberedGroup()
if (start) joinGroup(start)
else render()

window.addEventListener('online', render)
window.addEventListener('offline', render)
// back button: browsers may bring this page back frozen, with its connection gone
window.addEventListener('pageshow', (e) => e.persisted && location.reload())

setupBeacon()
initAnalytics('')

// Nothing here can be lost, so a new version swaps in as soon as you pause: no box open, nobody typing or tapping.
let touchedAt = 0
for (const e of ['pointerdown', 'scroll', 'keydown']) window.addEventListener(e, () => (touchedAt = Date.now()), { passive: true })
const settled = () => !leaving && !document.querySelector('dialog[open]') && !(document.activeElement instanceof HTMLInputElement) && Date.now() - touchedAt > 1200
function whenSettled(run: () => void) {
  if (settled() || document.visibilityState === 'hidden') run()
  else setTimeout(() => whenSettled(run), 400)
}
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const update = registerSW({
    immediate: true,
    onNeedRefresh: () => whenSettled(() => void update(true)),
    onNeedReload: () => whenSettled(() => location.reload()),
    onRegisteredSW(_url, reg) {
      // coming back to a tab or a home-screen app isn't a page load, so ask for news then
      document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && navigator.onLine && reg?.update().catch(() => {}))
    },
  })
}
