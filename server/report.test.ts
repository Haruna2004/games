import { afterEach, describe, expect, it, vi } from 'vitest'
import { periodOf } from '../kit/shared/events'
import { formatReport, reportSql, sendReport, type StatRow } from './report'

const row = (name: string, game: string, detail: string, now: number, before: number): StatRow => ({ name, game, detail, now, before })
const at = (s: string) => Date.parse(s)

describe('report', () => {
  it('covers three full days', () => {
    expect([at('2026-12-26T23:59:59Z'), at('2026-12-27T00:00:00Z'), at('2026-12-29T23:59:59Z'), at('2026-12-30T00:00:00Z')].map(periodOf)).toEqual([-1, 0, 0, 1])
    expect(reportSql(1)).toContain("day >= '2026-12-27' AND day < '2027-01-02'")
  })
  it('gives numbers and growth, one subject per message, in plain text', () => {
    const out = formatReport([
      row('person', '', 'new', 30, 20), row('person', '', 'back', 12, 15), row('visit', '', 'android', 60, 50), row('visit', '', 'ios', 20, 50),
      row('start', 'whot', 'bot', 40, 40), row('start', 'whot', 'online', 10, 0), row('start', 'ludo', 'online', 5, 0), row('open', 'chess', '', 3, 0),
      row('time', 'whot', '', 7500, 0), row('country', '', 'NG', 40, 1), row('invite_open', '', '', 2, 2), row('note', '', '', 1, 0),
    ], 1)
    expect(out).toEqual([
      '<b>Fabric Games</b>\n30 Dec to 1 Jan\n\nPeople: <b>42</b>  +20%\nVisits: <b>80</b>  −20%\nGames played: <b>55</b>  +38%\nTime on site: <b>2h 5m</b>  new\n\n30 new people, 12 came back',
      '<b>Games</b>\n\nWhot: <b>50</b>  +25%\nLudo: <b>5</b>  new\n\n40 against the computer\n15 online\n\nOpened, not played: Chess',
      '<b>Friends</b>\n\nGroups started: <b>0</b>\nInvite links opened: <b>2</b>  no change',
      '<b>Audience</b>\n\nAndroid: <b>75%</b>\niPhone: <b>25%</b>\n\nNigeria: <b>40</b>\n\nNotes from players: <b>1</b>  new',
    ])
    expect(out.join('')).not.toMatch(/\p{Extended_Pictographic}/u)
  })
  it('claims no growth the first time, and says little when little happened', () => {
    expect(formatReport([row('visit', '', 'ios', 5, 1)], 0).join('')).not.toMatch(/%$|\+|new/m)
    expect(formatReport([], 1)).toHaveLength(1)
  })

  afterEach(() => vi.unstubAllGlobals())
  const run = async (now: string, { sent = false, ok = true } = {}) => {
    const marked: unknown[] = []
    const call = vi.fn(async () => new Response('{}', { status: ok ? 200 : 500 }))
    vi.stubGlobal('fetch', call)
    const DB = { prepare: (sql: string) => ({ all: async () => ({ results: [] }), bind: (p: number) => ({ first: async () => (sent ? {} : null), run: async () => sql.startsWith('INSERT') && marked.push(p) }) }) }
    await sendReport({ DB, TELEGRAM_BOT_TOKEN: 't', TELEGRAM_CHAT_ID: '7' } as unknown as Parameters<typeof sendReport>[0], at(now))
    return [call.mock.calls.length, marked]
  }
  it('sends each period once, and again tomorrow if it failed', async () => {
    expect(await run('2026-12-29T07:00:00Z')).toEqual([0, []]) // not finished yet
    expect(await run('2026-12-30T07:00:00Z')).toEqual([1, [0]])
    expect(await run('2026-12-31T07:00:00Z', { sent: true })).toEqual([0, []])
    vi.spyOn(console, 'error').mockImplementationOnce(() => {})
    expect(await run('2026-12-30T07:00:00Z', { ok: false })).toEqual([1, []])
  })
})
