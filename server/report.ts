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
const time = (s: number) => (s < 3600 ? `${Math.round(s / 60)}m` : `${Math.floor(s / 3600)}h ${Math.round((s % 3600) / 60)}m`)
const MODES: Record<string, string> = { solo: 'solo', bot: 'vs computer', local: 'same phone', online: 'online' }
const PLATFORMS: Record<string, string> = { ios: 'iPhone', android: 'Android', desktop: 'Computer', other: 'Other' }

export function formatReport(rows: StatRow[], period: number): string {
  const compare = period > 0 // the very first period has nothing to grow from
  const sum = (name: string, by: Partial<Pick<StatRow, 'game' | 'detail'>> = {}) =>
    rows
      .filter((r) => r.name === name && (by.game === undefined || r.game === by.game) && (by.detail === undefined || r.detail === by.detail))
      .reduce((t, r) => ({ now: t.now + r.now, before: t.before + r.before }), { now: 0, before: 0 })
  const growth = ({ now, before }: { now: number; before: number }) => {
    if (!compare || (!now && !before)) return ''
    if (now === before) return ' (same)'
    if (!before) return ' (new)'
    return ` (${now > before ? '▲' : '▼'} ${num(Math.round((Math.abs(now - before) / before) * 100))}%)`
  }
  const line = (label: string, t: { now: number; before: number }, show = num) => `${label}: <b>${show(t.now)}</b>${growth(t)}`
  /** The biggest few of a split, as shares or counts. */
  const split = (name: string, key: 'game' | 'detail') => {
    const m = new Map<string, number>()
    for (const r of rows) if (r.name === name && r.now) m.set(r[key], (m.get(r[key]) ?? 0) + r.now)
    return [...m].sort((a, b) => b[1] - a[1])
  }

  const day = (index: number) => new Date(index * 86_400_000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
  const out = [`📊 <b>Fabric Games</b> · ${day(periodStart(period))} to ${day(periodStart(period + 1) - 1)}`, '']

  const people = sum('person')
  out.push(line('👥 People', people))
  if (people.now) out.push(`      ${num(sum('person', { detail: 'new' }).now)} new, ${num(sum('person', { detail: 'back' }).now)} returning`)
  out.push(line('🚪 Visits', sum('visit')), line('🎮 Games played', sum('start')), line('⏱ Time on site', sum('time'), time))

  const games = split('start', 'game')
  if (games.length) {
    out.push('', '<b>Most played</b>')
    games.slice(0, 5).forEach(([g], i) => out.push(`${i + 1}. ${escapeHtml(GAMES[g as GameId]?.name ?? g)}: <b>${num(sum('start', { game: g }).now)}</b>${growth(sum('start', { game: g }))}`))
    out.push(`How: ${split('start', 'detail').map(([m, n]) => `${num(n)} ${MODES[m] ?? m}`).join(', ')}`)
  }
  const opened = split('open', 'game').filter(([g]) => !games.some(([p]) => p === g)).slice(0, 5)
  if (opened.length) out.push(`Opened but not played: ${opened.map(([g]) => escapeHtml(GAMES[g as GameId]?.name ?? g)).join(', ')}`)

  out.push('', '<b>Friends</b>', line('Groups started', sum('room_create')), line('Invite links opened', sum('invite_open')))
  const seek = sum('match_seek')
  if (seek.now) out.push(`Looked for a stranger: <b>${num(seek.now)}</b>, found one: <b>${num(sum('match_found').now)}</b>`)

  const total = sum('visit').now
  const countries = split('country', 'detail').slice(0, 4)
  if (total || countries.length) out.push('')
  if (total) out.push(`📱 ${split('visit', 'detail').map(([p, n]) => `${PLATFORMS[p] ?? p} ${Math.round((n / total) * 100)}%`).join(', ')}`)
  if (countries.length) out.push(`🌍 ${countries.map(([c, n]) => `${c} ${num(n)}`).join(', ')}`)
  const installs = sum('install', { detail: 'accepted' })
  if (installs.now) out.push(line('📲 Installs', installs))
  out.push(line('💬 Notes from players', sum('note')))
  return out.join('\n')
}

/** Runs every morning. Sends the last finished period once; if Telegram was down, tomorrow tries again. */
export async function sendReport(env: TelegramEnv & { DB: D1Database }, now = Date.now()): Promise<void> {
  const period = periodOf(now) - 1
  if (period < 0 || (await env.DB.prepare('SELECT 1 FROM reports WHERE period = ?1').bind(period).first())) return
  const { results } = await env.DB.prepare(reportSql(period)).all<StatRow>()
  if (await tell(env, formatReport(results, period))) await env.DB.prepare('INSERT OR IGNORE INTO reports (period) VALUES (?1)').bind(period).run()
}

