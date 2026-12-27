import { expect, it } from 'vitest'
import { growth, niceMax, summarize, type Row } from './summary'

const DAY = 86_400_000
const start = Date.UTC(2026, 11, 27) / DAY
const row = (day: number, name: string, game: string, detail: string, n: number): Row => ({ day: new Date((start + day) * DAY).toISOString().slice(0, 10), name, game, detail, n })

it('adds up the range and compares with the days before', () => {
  const rows = [row(0, 'visit', '', 'ios', 4), row(7, 'visit', '', 'ios', 5), row(13, 'visit', '', 'android', 3), row(13, 'person', '', 'new', 2), row(13, 'person', '', 'back', 1), row(13, 'start', 'whot', 'bot', 4), row(13, 'end', 'whot', 'win', 3), row(13, 'open', 'chess', '', 1)]
  const s = summarize({ today: start + 13, start, rows }, 7)
  const m = Object.fromEntries(s.metrics.map((x) => [x.id, x]))
  expect([m.visits.total, m.visits.before, m.new.total, m.back.total]).toEqual([8, 4, 2, 1])
  expect(m.visits.series.map((b) => b.n)).toEqual([5, 0, 0, 0, 0, 0, 3])
  expect(s.games.slice(0, 2)).toMatchObject([{ game: 'whot', played: 4, finished: 0.75 }, { game: 'chess', opened: 1, finished: null }])
  expect(s.platforms).toEqual([{ key: 'ios', n: 5 }, { key: 'android', n: 3 }])
})
it('claims no growth without a full stretch before', () => {
  expect(summarize({ today: start + 12, start, rows: [] }, 7).metrics[0].before).toBeNull()
  expect(summarize({ today: start + 90, start, rows: [] }, 0).metrics[0].before).toBeNull()
})
it('goes by week when it gets long, missing no day', () => {
  const series = summarize({ today: start + 99, start, rows: [] }, 0).metrics[0].series
  expect(series).toHaveLength(15)
  expect([series[0].from, series.at(-1)!.to]).toEqual([start, start + 99])
  for (let i = 1; i < 15; i++) expect(series[i].from).toBe(series[i - 1].to + 1)
})
it('words growth, and rounds the axis up', () => {
  expect([growth(3, 2)?.text, growth(1, 2)?.text, growth(2, 2)?.text, growth(1, 0)?.text, growth(1, null), growth(0, 0)]).toEqual(['+50%', '−50%', 'no change', 'from none', null, null])
  expect([0, 1, 3, 9, 10, 11, 85, 100, 130].map((n) => niceMax(n))).toEqual([2, 2, 4, 10, 10, 12, 100, 100, 160])
  expect(niceMax(500, 60)).toBe(600)
})
