// The three-day report: totals for the last three full days (UTC), next to the three before.
import { periodOf, periodStart } from '../kit/shared/events'
import { GAMES, type GameId } from '../kit/shared/games'
import { escapeHtml, tell, type TelegramEnv } from './telegram'

export interface StatRow {
  name: string
  game: string
  detail: string
  now: number
  before: number
}

const dayKey = (index: number) => new Date(index * 86_400_000).toISOString().slice(0, 10)

/** Totals for one period and the one before it. The dates are ours, never a visitor's. */
export function reportSql(period: number): string {
  const [from, to, prev] = [periodStart(period), periodStart(period + 1), periodStart(period - 1)].map(dayKey)
  return `SELECT name, game, detail, SUM(CASE WHEN day >= '${from}' THEN n ELSE 0 END) AS now, SUM(CASE WHEN day < '${from}' THEN n ELSE 0 END) AS before FROM stats WHERE day >= '${prev}' AND day < '${to}' GROUP BY name, game, detail UNION ALL SELECT 'note', '', '', COALESCE(SUM(at >= '${from}'), 0), COALESCE(SUM(at < '${from}'), 0) FROM feedback WHERE at >= '${prev}' AND at < '${to}'`
}

const num = (n: number) => n.toLocaleString('en-GB')
const time = (s: number) => (s < 3600 ? `${Math.round(s / 60)} min` : `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`)
const MODES: Record<string, string> = { solo: 'solo', bot: 'against the computer', local: 'on one phone', online: 'online' }
const PLATFORMS: Record<string, string> = { ios: 'iPhone', android: 'Android', desktop: 'Computer', other: 'Other' }
const country = (code: string) => (code === '??' ? 'Unknown' : (new Intl.DisplayNames('en', { type: 'region', fallback: 'code' }).of(code) ?? code))
const gameName = (g: string) => escapeHtml(GAMES[g as GameId]?.name ?? g)

interface Total {
  now: number
  before: number
}

/** The report as a few short messages, one per subject. Subjects with nothing to say are left out. */
export function formatReport(rows: StatRow[], period: number): string[] {
  const compare = period > 0 // the very first period has nothing to grow from
  const sum = (name: string, by: Partial<Pick<StatRow, 'game' | 'detail'>> = {}): Total =>
    rows
      .filter((r) => r.name === name && (by.game === undefined || r.game === by.game) && (by.detail === undefined || r.detail === by.detail))
      .reduce((t, r) => ({ now: t.now + r.now, before: t.before + r.before }), { now: 0, before: 0 })
  const growth = ({ now, before }: Total) => {
    if (!compare || (!now && !before)) return ''
    if (now === before) return '  no change'
    if (!before) return '  new'
    return `  ${now > before ? '+' : '−'}${num(Math.round((Math.abs(now - before) / before) * 100))}%`
  }
  const line = (label: string, t: Total, show = num) => `${label}: <b>${show(t.now)}</b>${growth(t)}`
  /** What a count is made of, biggest first. */
  const split = (name: string, key: 'game' | 'detail') => {
    const m = new Map<string, number>()
    for (const r of rows) if (r.name === name && r.now) m.set(r[key], (m.get(r[key]) ?? 0) + r.now)
    return [...m].sort((a, b) => b[1] - a[1])
  }
  const day = (index: number) => new Date(index * 86_400_000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })

  const people = sum('person')
  const overview = [
    '<b>Fabric Games</b>',
    `${day(periodStart(period))} to ${day(periodStart(period + 1) - 1)}`,
    '',
    line('People', people),
    line('Visits', sum('visit')),
    line('Games played', sum('start')),
    line('Time on site', sum('time'), time),
  ]
  if (people.now) overview.push('', `${num(sum('person', { detail: 'new' }).now)} new people, ${num(sum('person', { detail: 'back' }).now)} came back`)

  const played = split('start', 'game')
  const skipped = split('open', 'game').filter(([g]) => !played.some(([p]) => p === g)).slice(0, 5)
  const games = ['<b>Games</b>', '']
  for (const [g] of played.slice(0, 5)) games.push(line(gameName(g), sum('start', { game: g })))
  if (played.length) games.push('', ...split('start', 'detail').map(([m, n]) => `${num(n)} ${MODES[m] ?? m}`))
  if (skipped.length) games.push(...(played.length ? [''] : []), `Opened, not played: ${skipped.map(([g]) => gameName(g)).join(', ')}`)

  const [groups, invites, seek] = [sum('room_create'), sum('invite_open'), sum('match_seek')]
  const friends = ['<b>Friends</b>', '', line('Groups started', groups), line('Invite links opened', invites)]
  if (seek.now) friends.push('', `${num(seek.now)} looked for a stranger, ${num(sum('match_found').now)} found one`)

  const visits = sum('visit').now
  const audience = ['<b>Audience</b>', '', ...split('visit', 'detail').map(([p, n]) => `${PLATFORMS[p] ?? p}: <b>${Math.round((n / visits) * 100)}%</b>`)]
  const countries = split('country', 'detail').slice(0, 5)
  if (countries.length) audience.push('', ...countries.map(([c, n]) => `${escapeHtml(country(c))}: <b>${num(n)}</b>`))
  const [installs, notes] = [sum('install', { detail: 'accepted' }), sum('note')]
  const extra = [installs.now ? line('Installs', installs) : '', notes.now ? line('Notes from players', notes) : ''].filter(Boolean)
  if (extra.length) audience.push('', ...extra)

  return [
    overview,
    played.length || skipped.length ? games : [],
    groups.now || invites.now || seek.now ? friends : [],
    visits || countries.length || extra.length ? audience : [],
  ].filter((m) => m.length).map((m) => m.join('\n'))
}

/** Runs every morning. Sends the last finished period once; if Telegram was down, tomorrow tries again. */
export async function sendReport(env: TelegramEnv & { DB: D1Database }, now = Date.now()): Promise<void> {
  const period = periodOf(now) - 1
  if (period < 0 || (await env.DB.prepare('SELECT 1 FROM reports WHERE period = ?1').bind(period).first())) return
  const { results } = await env.DB.prepare(reportSql(period)).all<StatRow>()
  const [first, ...rest] = formatReport(results, period)
  if (!(await tell(env, first))) return
  for (const text of rest) await tell(env, text, true) // one after another, so they arrive in order; only the first makes a sound
  await env.DB.prepare('INSERT OR IGNORE INTO reports (period) VALUES (?1)').bind(period).run()
}

