// The hub: a quilt of games, and the place a group of friends meets. Plain DOM, so it opens fast.
import { registerSW } from 'virtual:pwa-register'
import '@kit/styles/fonts.css'
import '@kit/styles/base.css'
import '@kit/styles/controls.css'
import '@kit/ui/Sheet.css'
import './hub.css'
import { initAnalytics, track } from '@kit/lib/analytics'
import { setupBeacon } from '@kit/lib/beacon'
import { getProfile, updateProfile, type ThemePref } from '@kit/lib/profile'
import { connectGroup, forgetGroup, gameUrl, groupLink, peekGroups, rememberGroup, rememberedGroup, savedGroups, type GroupConnection } from '@kit/net/group'
import { GAMES, GAME_IDS, isOnlineGame, seatsLabel, type GameId, type GameInfo } from '@kit/shared/games'
import { TITLE_MAX, cleanTitle, type GroupPeek, type GroupState } from '@kit/shared/group'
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
      const old = group
      group = g
      you = me
      // someone came, went or renamed it: keep the box true, but not under your typing
      if (groupBox.open && JSON.stringify(old) !== JSON.stringify(g) && document.activeElement?.id !== 'group-title') drawGroupSettings()
      render()
    },
    onGo: (game) => open(game),
    onFull() {
      stepOut()
      toast('That group is full')
    },
    onGone(why) {
      stepOut()
      toast(why)
    },
    onMoved: (to) => joinGroup(to), // same friends, new code
    onLink(open) {
      linked = open
      if (!open) render()
    },
  })
  render()
}

/** Leaves the page's group. Your place in it is kept, unless you leave for good. */
function stepOut(forGood = false) {
  if (forGood) conn?.leave()
  else conn?.close()
  conn = null
  code = group = null
  forgetGroup()
  groupBox.close()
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

// ---------- the group box: your groups, or the one you're in ----------

const groupBox = $<HTMLDialogElement>('group-box')
groupBox.addEventListener('click', (e) => e.target === groupBox && groupBox.close())
const done = () => h('button', { type: 'button', class: 'btn is-wide', onclick: () => groupBox.close() }, 'Done')

/** "Ben", "Ben and Cora", "Ben, Cora and 2 more" */
function names(all: string[]): string {
  if (all.length <= 2) return all.join(' and ')
  return all.length === 3 ? `${all[0]}, ${all[1]} and ${all[2]}` : `${all[0]}, ${all[1]} and ${all.length - 2} more`
}

function drawGroups(now?: GroupPeek[]) {
  const list = savedGroups()
  const by = new Map(now?.flatMap((p) => ('gone' in p ? [] : [[p.code, p] as const])))
  groupBox.setAttribute('aria-label', 'Your groups')
  groupBox.replaceChildren(
    h('h2', {}, 'Your groups'),
    list.length
      ? h('ul', { class: 'groups' }, ...list.map((g) => {
          const p = by.get(g.code)
          const live = p?.game ? `In ${GAMES[p.game].name}` : p?.here ? `${p.here} here now` : ''
          const who = names(g.others)
          return h('li', {},
            h('button', { type: 'button', class: 'choice', onclick: () => (groupBox.close(), joinGroup(g.code)) },
              h('span', { class: 'choice-text' },
                h('span', { class: 'choice-label' }, g.title || who),
                g.title && who ? h('span', { class: 'choice-blurb' }, who) : null,
              ),
              live ? h('span', { class: 'group-live' }, live) : null,
            ))
        }))
      : h('p', { class: 'sheet-text' }, 'Groups you play in show up here.'),
    done(),
  )
}
function showGroups() {
  drawGroups()
  groupBox.showModal()
  peekGroups().then(
    (now) => {
      if (groupBox.open && !code) drawGroups(now)
      renderFriends()
    },
    () => {}, // offline: the list still opens
  )
}

let removing: number | null = null // asked once, tap again to do it
function drawGroupSettings() {
  if (!group) return groupBox.close()
  const g = group
  const title = h('input', {
    class: 'text-input', id: 'group-title', value: g.title, maxLength: TITLE_MAX, placeholder: 'Sunday Whot', autocomplete: 'off', enterKeyHint: 'done',
    onchange: () => conn?.title(cleanTitle(title.value)),
    onkeydown: (e: KeyboardEvent) => e.key === 'Enter' && title.blur(),
  })
  const others = g.owner === you ? g.members.filter((m) => m.id !== you) : []
  const busy = g.members.some((m) => m.at && m.at !== 'hub')
  groupBox.setAttribute('aria-label', 'Group settings')
  groupBox.replaceChildren(
    h('h2', {}, 'Group settings'),
    h('label', { class: 'field' }, h('span', { class: 'section-title' }, 'Name'), title),
    ...(others.length ? [h('ul', { class: 'people' }, ...others.map((m) =>
      h('li', {},
        h('span', { class: 'person' }, m.name),
        h('span', { class: 'where' }),
        h('button', {
          type: 'button', class: 'link-btn', disabled: busy, ariaLabel: removing === m.id ? `Yes, remove ${m.name}` : `Remove ${m.name}`,
          onclick: () => {
            if (removing === m.id) conn?.remove(m.id)
            removing = removing === m.id ? null : m.id
            drawGroupSettings()
          },
        }, removing === m.id ? 'Sure?' : 'Remove'),
      ))), h('p', { class: 'field-note' }, busy ? "You can't remove anyone while friends are in a game." : 'Removing someone changes the code. Old links stop working.')] : []),
    done(),
    h('button', {
      type: 'button', class: 'link-btn',
      onclick: (e: Event) => {
        const b = e.currentTarget as HTMLButtonElement
        if (b.dataset.sure) return stepOut(true)
        b.dataset.sure = '1'
        b.textContent = 'Sure? Your wins here will go'
      },
    }, 'Leave for good'),
  )
}
function showGroupSettings() {
  removing = null
  drawGroupSettings()
  groupBox.showModal()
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
      h('div', { class: 'friends-head' },
        h('h2', {}, 'Play with friends'),
        savedGroups().length ? h('button', { class: 'link-btn', type: 'button', onclick: showGroups }, 'Your groups') : null,
      ),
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

  const kept = !!group && (group.members.length > 1 || !!group.title)
  const now = inGame()
  const status = !group || !linked
    ? navigator.onLine ? 'Connecting…' : "You're offline"
    : now ? `${GAMES[now].name} is on`
    : here() < 2 ? 'Waiting for friends' : 'Everyone here? Pick a game'
  friends.replaceChildren(
    ...(group?.title ? [h('h2', {}, group.title), h('p', { class: 'sheet-text' }, status)] : [h('h2', {}, status)]),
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
    kept
      ? h('div', { class: 'friends-foot' },
          h('button', { class: 'link-btn', type: 'button', onclick: showGroupSettings }, group?.title ? 'Group settings' : 'Name this group'),
          h('button', { class: 'link-btn', type: 'button', onclick: () => (stepOut(), toast("It's in Your groups")) }, 'Leave for now'),
        )
      : h('button', { class: 'link-btn', type: 'button', onclick: () => stepOut(true) }, 'Leave group'),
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

/** The files each game needs, listed at build time. Fetched as a finger lands, so the page opens from the browser's own copy. */
const files = JSON.parse($('game-files')?.textContent || '{}') as Partial<Record<GameId, string[]>>
function warm(g: GameId) {
  for (const f of files[g] ?? []) fetch(f).catch(() => {})
  delete files[g]
}

const patches = new Map(order.map((g, i) => {
  const note = h('span', { class: 'patch-note' })
  const el = h('a', {
    class: 'patch', href: `/${g}/`,
    onpointerdown: () => warm(g),
    onpointerenter: (e: PointerEvent) => e.pointerType === 'mouse' && warm(g),
    onclick: (e: MouseEvent) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey) return
      e.preventDefault()
      choose(g)
    },
  },
    h('img', {
      alt: '', width: 480, height: 360, draggable: false,
      // the first few are on screen at once; the rest wait for a scroll. These go before the address, or it's fetched at once.
      loading: i < 5 ? 'eager' : 'lazy',
      sizes: i ? '(min-width: 820px) 200px, 140px' : '(min-width: 820px) 300px, 230px',
      srcset: `/hub/${g}-small.webp 420w, /hub/${g}.webp 720w`,
      src: `/hub/${g}.webp`,
    }),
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
