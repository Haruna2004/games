// Anonymous usage events. No ids, names or room codes: see kit/shared/events.ts and server/events.ts.
// Events queue in memory + localStorage and go out in small batches. Failures are silent.
import type { EventMap, EventName } from '../shared/events'
import { MAX_EVENTS, periodOf } from '../shared/events'

const KEY = 'games:events'
const ENDPOINT = '/api/event'
const CAP = 200 // queued events; oldest dropped
const MAX_AGE = 7 * 86_400_000
const BATCH = 20 // well under the server's 25 events / 4 KB
const DEBOUNCE_MS = 5000

interface Queued {
  t: number // queued at (ms); stays local, never sent
  e: EventName
  [prop: string]: unknown
}

// Automated browsers (our own tests, crawlers) don't count. Dev: log only, unless ?analytics=1.
const enabled = !navigator.webdriver
const send = !import.meta.env.DEV || new URLSearchParams(location.search).has('analytics')

let mem: Queued[] = []

function read(): Queued[] {
  try {
    // storage is the truth (other tabs share it); memory is the fallback when it's blocked
    const raw = JSON.parse(localStorage.getItem(KEY) || '[]')
    mem = Array.isArray(raw) ? raw : []
  } catch {
    // blocked or corrupt: keep the in-memory queue
  }
  const min = Date.now() - MAX_AGE
  return mem.filter((q) => q && typeof q.e === 'string' && q.t > min)
}

function write(q: Queued[]) {
  mem = q.slice(-CAP)
  try {
    if (mem.length) localStorage.setItem(KEY, JSON.stringify(mem))
    else localStorage.removeItem(KEY)
  } catch {
    // storage full / blocked: memory queue still works
  }
}

let timer: ReturnType<typeof setTimeout> | undefined

type Args<E extends EventName> = Record<never, never> extends EventMap[E] ? [props?: EventMap[E]] : [props: EventMap[E]]

export function track<E extends EventName>(e: E, ...args: Args<E>) {
  try {
    if (!enabled) return
    const props = args[0] ?? {}
    if (!send) return console.debug('[analytics]', e, props)
    if (!person) return void (held.length < BATCH && held.push(() => track(e, ...args)))
    write([...read(), { ...props, game, t: Date.now(), e }])
    if (read().length >= BATCH) void flush()
    else if (timer === undefined) timer = setTimeout(() => void flush(), DEBOUNCE_MS)
  } catch {
    // analytics never breaks the game
  }
}

/** Sends queued events. `beacon` = page is going away: use sendBeacon (survives unload). */
export async function flush(beacon = false) {
  clearTimeout(timer)
  timer = undefined
  try {
    if (!send || !navigator.onLine) return
    // up to 4 batches per call; a batch is taken out of the queue first so other tabs don't resend it
    for (let i = 0; i < 4; i++) {
      const all = read()
      const batch = all.slice(0, Math.min(BATCH, MAX_EVENTS))
      if (!batch.length) return write([])
      write(all.slice(batch.length))
      const body = JSON.stringify({ events: batch.map(({ t: _t, ...rest }) => rest) })
      let ok = false
      try {
        if (beacon && navigator.sendBeacon) ok = navigator.sendBeacon(ENDPOINT, new Blob([body], { type: 'application/json' }))
        else {
          const res = await fetch(ENDPOINT, { method: 'POST', body, headers: { 'content-type': 'application/json' }, keepalive: true })
          ok = res.status < 500 // a 4xx batch will never be accepted: drop it
        }
      } catch {
        // offline or blocked
      }
      if (!ok) {
        write([...batch, ...read()]) // retry later
        return
      }
    }
  } catch {
    // silent
  }
}

let game = ''

const SEEN = 'games:seen'
const AWAY_MS = 30 * 60_000 // gone this long = a new visit

/** Counts a visit, and this device once per report. It remembers that here, so the server needs no ids. */
function countVisit() {
  if (!enabled || !send) return
  try {
    const now = Date.now()
    const seen = JSON.parse(localStorage.getItem(SEEN) ?? 'null') as { at: number; period: number } | null
    const period = periodOf(now)
    localStorage.setItem(SEEN, JSON.stringify({ at: now, period })) // storage first: if it's blocked, nothing is counted twice
    if (!seen || now - seen.at > AWAY_MS) track('visit', { platform: detectPlatform() })
    if (seen?.period !== period) track('person', { who: seen ? 'back' : 'new' })
  } catch {
    // storage blocked
  }
}

/** Still here until now, so coming back soon isn't a new visit. */
function stillHere() {
  try {
    const seen = JSON.parse(localStorage.getItem(SEEN) ?? 'null')
    if (seen) localStorage.setItem(SEEN, JSON.stringify({ ...seen, at: Date.now() }))
  } catch {
    // storage blocked
  }
}

// Bots and link previews open pages but never touch them. Nothing counts until someone taps, scrolls or
// presses a key; after that, the other pages they open in this tab count right away.
const TOUCHED = 'games:touched'
let person = false
try {
  person = sessionStorage.getItem(TOUCHED) === '1'
} catch {
  // storage blocked: each page waits for its own touch
}
const held: (() => void)[] = []
let checkedAt = 0

function onTouch(e: Event) {
  if (!e.isTrusted) return
  const now = Date.now()
  if (person && now - checkedAt < 60_000) return
  checkedAt = now
  person = true
  try {
    sessionStorage.setItem(TOUCHED, '1')
  } catch {
    // storage blocked
  }
  countVisit()
  for (const go of held.splice(0)) go()
}

let shownAt: number | null = null
function onShown() {
  shownAt = Date.now()
}
function onHidden() {
  if (shownAt !== null && person) {
    const durationSec = (Date.now() - shownAt) / 1000
    if (durationSec >= 3) track('time', { durationSec })
    stillHere()
  }
  shownAt = null
  void flush(true)
}

/** `id` is the game, or '' for the front page. */
export function initAnalytics(id: string) {
  game = id
  const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
  // a friend's link, not our own pages moving a group along
  if (nav?.type === 'navigate' && new URL(nav.name).searchParams.has('room') && !document.referrer.startsWith(location.origin)) track('invite_open')
  for (const type of ['pointerdown', 'wheel', 'keydown']) window.addEventListener(type, onTouch, { capture: true, passive: true }) // a finger scrolling starts with pointerdown
  if (document.visibilityState === 'visible') onShown()
  document.addEventListener('visibilitychange', () => (document.visibilityState === 'hidden' ? onHidden() : onShown()))
  window.addEventListener('pagehide', onHidden) // iOS Safari
  window.addEventListener('online', () => void flush())
  setTimeout(() => void flush(), DEBOUNCE_MS) // leftovers from the last session
}

// --- environment (coarse, for app_open)
export function detectPlatform(): EventMap['app_open']['platform'] {
  const ua = navigator.userAgent
  if (/android/i.test(ua)) return 'android'
  if (/iphone|ipad|ipod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'ios'
  if (/windows|macintosh|linux|cros/i.test(ua)) return 'desktop'
  return 'other'
}

export function detectDisplay(): EventMap['app_open']['display'] {
  const ios = (navigator as unknown as { standalone?: boolean }).standalone === true
  return ios || matchMedia('(display-mode: standalone)').matches ? 'standalone' : 'browser'
}
