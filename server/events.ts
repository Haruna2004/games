// POST /api/event: anonymous usage events, added up into daily counts in D1 (`stats`).
// No ids, cookies, IPs or room codes. The only request data kept is the 2-letter country.
// Pure parts (parseBody, sanitizeEvent, countersFor) are unit tested; handleEvent does the I/O.
import {
  DISPLAYS, GAMES, INSTALL_OUTCOMES, LEVELS, MAX_BODY_BYTES, MAX_EVENTS, MODES, OUTCOMES, PLATFORMS, REASONS,
  SETTING_KEYS, SETTING_VALUES, THEMES, UPDATE_WHENS, WHO, type EventName,
} from '../kit/shared/events'

type Field = 'mode' | 'level' | 'outcome' | 'reason' | 'platform' | 'display' | 'theme' | 'when' | 'who' | 'key' | 'value' | 'moves' | 'durationSec'

interface Rule {
  values?: readonly string[] // string enum
  max?: number // number, clamped to 0..max
  required?: boolean
}

const mode: Rule = { values: MODES, required: true }
const level: Rule = { values: LEVELS }
const moves: Rule = { max: 300 }
const none = {}
const wait: Rule = { max: 3600 } // matchmaking wait, seconds

// Whitelist: event name -> allowed props. Anything else is dropped.
const SPEC: Record<EventName, Partial<Record<Field, Rule>>> = {
  visit: { platform: { values: PLATFORMS, required: true } },
  person: { who: { values: WHO, required: true } },
  time: { durationSec: { max: 7200 } }, // a screen left on isn't play
  invite_open: none,
  app_open: {
    platform: { values: PLATFORMS, required: true },
    display: { values: DISPLAYS, required: true },
    theme: { values: THEMES, required: true },
    mode,
  },
  game_start: { mode, level },
  game_end: {
    mode,
    level,
    outcome: { values: OUTCOMES, required: true },
    reason: { values: REASONS },
    moves,
    durationSec: { max: 86_400 },
  },
  game_abandon: { mode, level, moves },
  sort: { mode },
  undo: { mode },
  room_create: none,
  room_join: none,
  room_full: none,
  rematch: none,
  install: { outcome: { values: INSTALL_OUTCOMES, required: true } },
  ios_hint_shown: none,
  update_applied: { when: { values: UPDATE_WHENS, required: true } },
  reaction: none,
  voice_note: none,
  match_seek: none,
  match_found: { durationSec: wait },
  match_cancel: { durationSec: wait },
  match_timeout: none,
  match_fallback_bot: { durationSec: wait },
  setting: { key: { values: SETTING_KEYS, required: true }, value: { required: true, values: Object.values(SETTING_VALUES).flat() } },
}

/** An event with only known fields left. */
export type CleanEvent = { e: EventName; game: string } & Partial<Record<Exclude<Field, 'moves' | 'durationSec'>, string>> & Partial<Record<'moves' | 'durationSec', number>>

const isEvent = (name: string): name is EventName => Object.hasOwn(SPEC, name)

/** Parses and size-checks a request body. Returns the raw events array, or null for a 400. */
export function parseBody(text: string): unknown[] | null {
  if (text.length > MAX_BODY_BYTES || new TextEncoder().encode(text).length > MAX_BODY_BYTES) return null
  let body: unknown
  try {
    body = JSON.parse(text)
  } catch {
    return null
  }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return null
  const events = (body as { events?: unknown }).events
  if (!Array.isArray(events) || events.length === 0 || events.length > MAX_EVENTS) return null
  return events
}

export const cleanCountry = (v: unknown) => (typeof v === 'string' && /^[A-Z]{2}$/.test(v) ? v : '')

/** Whitelists one event: unknown names/props are dropped, numbers clamped, strings must be enum values. */
export function sanitizeEvent(raw: unknown): CleanEvent | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null
  const o = raw as Record<string, unknown>
  const name = o.e
  if (typeof name !== 'string' || !isEvent(name)) return null

  const spec = SPEC[name]
  const s: Partial<Record<Field, string | number>> = {}
  for (const [field, rule] of Object.entries(spec) as [Field, Rule][]) {
    const v = o[field]
    if (v === undefined || v === null) {
      if (rule.required) return null
      continue
    }
    if (rule.values) {
      if (typeof v !== 'string' || !rule.values.includes(v)) return null
      s[field] = v
    } else if (typeof v === 'number' && Number.isFinite(v)) {
      s[field] = Math.min(Math.max(Math.round(v), 0), rule.max ?? 0)
    } else if (rule.required) return null
  }
  // a setting value must belong to its key
  if (name === 'setting' && !SETTING_VALUES[s.key as keyof typeof SETTING_VALUES]?.includes(String(s.value))) return null

  if (s.mode !== 'bot') delete s.level
  return { ...s, e: name, game: (GAMES as string[]).includes(o.game as string) ? (o.game as string) : '' } as CleanEvent
}

export type Counter = [name: string, game: string, detail: string, n: number]

/** What an event adds to the day's counts. */
export function countersFor(ev: CleanEvent, country = ''): Counter[] {
  const one = (name: string, detail = ''): Counter => [name, ev.game, detail, 1]
  switch (ev.e) {
    case 'person':
      return [['person', '', ev.who!, 1], ['country', '', country || '??', 1]]
    case 'visit':
      return [['visit', '', ev.platform!, 1]]
    case 'time':
      return ev.durationSec ? [['time', ev.game, '', ev.durationSec]] : []
    case 'app_open':
      return [one('open'), ['display', '', ev.display!, 1]]
    case 'game_start':
      return [one('start', ev.mode)]
    case 'game_end':
      return [one('end', ev.outcome)]
    case 'game_abandon':
      return [one('abandon', ev.mode)]
    case 'setting':
      return [one('setting', `${ev.key}:${ev.value}`)]
    default:
      return [one(ev.e, ev.outcome ?? ev.when ?? '')]
  }
}

interface EventRequest {
  method: string
  url: string
  headers: Headers
  text(): Promise<string>
  cf?: { country?: unknown }
}

const res = (status: number) => new Response(null, { status })

interface EventEnv {
  DB: D1Database
  EVENT_LIMIT: RateLimit
}

export async function handleEvent(request: EventRequest, env: EventEnv): Promise<Response> {
  if (request.method !== 'POST') return new Response(null, { status: 405, headers: { allow: 'POST' } })

  // cheap guards: same-origin only, declared size
  const origin = request.headers.get('origin')
  if (origin !== new URL(request.url).origin) return res(400)
  const len = Number(request.headers.get('content-length'))
  if (len > MAX_BODY_BYTES) return res(400)

  const events = parseBody(await request.text())
  if (!events) return res(400)

  // the address is only used to slow down floods, and is never stored
  const { success } = await env.EVENT_LIMIT.limit({ key: request.headers.get('cf-connecting-ip') ?? 'unknown' })
  if (!success) return res(429)

  const country = cleanCountry(request.cf?.country)
  const totals = new Map<string, Counter>()
  for (const raw of events) {
    const ev = sanitizeEvent(raw)
    if (!ev) continue
    for (const c of countersFor(ev, country)) {
      const key = c.slice(0, 3).join('|')
      const had = totals.get(key)
      if (had) had[3] += c[3]
      else totals.set(key, c)
    }
  }
  if (!totals.size) return res(204)
  try {
    const add = env.DB.prepare("INSERT INTO stats (day, name, game, detail, n) VALUES (date('now'), ?1, ?2, ?3, ?4) ON CONFLICT DO UPDATE SET n = n + excluded.n")
    await env.DB.batch([...totals.values()].map((c) => add.bind(...c)))
  } catch (e) {
    console.error('stats failed', (e as Error).message) // counting never gets in the way of playing
  }
  return res(204)
}
