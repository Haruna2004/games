// Turns daily counts into the numbers on the stats page. Days are whole numbers since 1970 (UTC).
import { GAMES, GAME_IDS } from '@kit/shared/games'

export interface Row {
  day: string
  name: string
  game: string
  detail: string
  n: number
}
export interface Data {
  today: number
  start: number // first day counted
  rows: Row[]
}

export const METRICS = [
  { id: 'new', label: 'New people', name: 'person', detail: 'new' },
  { id: 'back', label: 'Came back', name: 'person', detail: 'back' },
  { id: 'visits', label: 'Visits', name: 'visit' },
  { id: 'games', label: 'Games played', name: 'start' },
  { id: 'time', label: 'Time on site', name: 'time' },
  { id: 'invites', label: 'Invites opened', name: 'invite_open' },
] as const satisfies { id: string; label: string; name: string; detail?: string }[]
export type MetricId = (typeof METRICS)[number]['id']

const dayIndex = (day: string) => Date.parse(day) / 86_400_000

export function summarize({ today, start, rows }: Data, days: number) {
  const from = days ? Math.max(start, today - days + 1) : start
  const within = (a: number, b: number) => rows.filter((r) => dayIndex(r.day) >= a && dayIndex(r.day) <= b)
  const now = within(from, today)
  // growth needs a full stretch of days before this one
  const before = days && today - days * 2 + 1 >= start ? within(today - days * 2 + 1, today - days) : null

  const total = (list: Row[], name: string, by: { detail?: string; game?: string } = {}) =>
    list.reduce((t, r) => (r.name === name && (by.detail === undefined || r.detail === by.detail) && (by.game === undefined || r.game === by.game) ? t + r.n : t), 0)
  const split = (name: string) => {
    const m = new Map<string, number>()
    for (const r of now) if (r.name === name) m.set(r.detail, (m.get(r.detail) ?? 0) + r.n)
    return [...m].map(([key, n]) => ({ key, n })).sort((a, b) => b.n - a.n)
  }

  const length = today - from + 1
  const step = length > 62 ? 7 : 1 // long stretches go by week, the last one ending today
  const buckets = Array.from({ length: Math.ceil(length / step) }, (_, i, all = Math.ceil(length / step)) => {
    const to = today - (all - 1 - i) * step
    return { from: Math.max(from, to - step + 1), to }
  })

  return {
    from,
    to: today,
    metrics: METRICS.map((m) => {
      const by = 'detail' in m ? { detail: m.detail } : {}
      return {
        ...m,
        total: total(now, m.name, by),
        before: before && total(before, m.name, by),
        series: buckets.map((b) => ({ ...b, n: total(within(b.from, b.to), m.name, by) })),
      }
    }),
    games: GAME_IDS.map((game) => {
      const [opened, played, finished] = ['open', 'start', 'end'].map((name) => total(now, name, { game }))
      return { game, name: GAMES[game].name, opened, played, finished: played ? Math.min(1, finished / played) : null, time: total(now, 'time', { game }) }
    }).sort((a, b) => b.played - a.played || b.opened - a.opened),
    modes: split('start'),
    platforms: split('visit'),
    countries: split('country').slice(0, 8),
    groups: total(now, 'room_create'),
    rematches: total(now, 'rematch'),
    seek: total(now, 'match_seek'),
    found: total(now, 'match_found'),
    installs: total(now, 'install', { detail: 'accepted' }),
    notes: total(now, 'note'),
  }
}
export type Summary = ReturnType<typeof summarize>

/** The change since the days before, in words; null when there's nothing to compare. */
export function growth(now: number, before: number | null): { text: string; up: boolean | null } | null {
  if (before === null || (!now && !before)) return null
  if (now === before) return { text: 'no change', up: null }
  if (!before) return { text: 'from none', up: true }
  return { text: `${now > before ? '+' : '−'}${Math.round((Math.abs(now - before) / before) * 100).toLocaleString('en-GB')}%`, up: now > before }
}

/** A round number at or above the tallest column, that halves cleanly. */
export function niceMax(max: number, unit = 1): number {
  const v = max / unit
  if (v <= 2) return 2 * unit
  const pow = 10 ** Math.floor(Math.log10(v))
  for (const k of [1, 1.2, 1.6, 2, 4, 6, 8, 10]) if (k * pow >= v && (k * pow) % 2 === 0) return k * pow * unit
  return 20 * pow * unit
}
