// Stitch Together: one needle, two people. One moves it side to side, the other up and down.
import type { Rules, Seat, TableState, TableView } from '../../../kit/shared/table'
import { HOLES, PATTERN_IDS, type PatternId, type Pt } from './patterns'

export const REACH = 26 // this close to a hole, the needle goes in
export const WIDE = 48 // further than this from the line is a slip
const BACK = 34 // and this close again ends it

export type Axis = 0 | 1 // x or y
export type Action = { t: 'pick'; pattern: PatternId } | { t: 'move'; v: number }
export interface State extends TableState {
  pattern: PatternId | null
  at: Pt
  next: number // the hole to go for
  slips: number
  off: boolean
  worst: Pt | null // furthest from the line since the last hole
  bends: (Pt | null)[] // how each stitch turned out
}
export type View = State & TableView

/** Whoever starts has side to side. They swap every game. */
export const axisOf = (s: Pick<State, 'starter'>, seat: Seat): Axis => (seat === s.starter ? 0 : 1)
export const seatOf = (s: Pick<State, 'starter'>, axis: Axis): Seat => (axis === 0 ? s.starter : 1 - s.starter)

export function away(p: Pt, a: Pt, b: Pt) {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]]
  const t = Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)))
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy)
}

function step(s: State, axis: Axis, v: number): State {
  const holes = HOLES[s.pattern!]
  const from = s.at
  const at: Pt = axis === 0 ? [v, from[1]] : [from[0], v]
  const [a, b] = [holes[s.next - 1], holes[s.next]]
  const far = away(at, a, b)
  const next: State = { ...s, at }
  if (far > 12 && (!s.worst || far > away(s.worst, a, b))) next.worst = at
  // a quick hand can pass right over a hole: that counts
  if (away(b, from, at) <= REACH) {
    const last = s.next === holes.length - 1
    return { ...next, ply: s.ply + 1, next: s.next + 1, off: false, worst: null, bends: [...s.bends, next.worst], result: last ? { winner: null, reason: 'solved' } : null }
  }
  if (!s.off && far > WIDE) return { ...next, ply: s.ply + 1, off: true, slips: s.slips + 1 }
  if (s.off && far < BACK) return { ...next, ply: s.ply + 1, off: false }
  return next
}

export const rules: Rules<State, Action, View> = {
  seats: 2,
  turnMs: 0,
  strikes: 0,
  live: true,
  clock: () => null,

  newGame: (active, starter) => ({ active, starter, turn: starter, ply: 0, result: null, pattern: null, at: [500, 500], next: 1, slips: 0, off: false, worst: null, bends: [] }),

  parse(o) {
    const a = o as Record<string, unknown> | null
    if (typeof a !== 'object' || !a) return null
    if (a.t === 'pick') return PATTERN_IDS.includes(a.pattern as PatternId) ? { t: 'pick', pattern: a.pattern as PatternId } : null
    return a.t === 'move' && Number.isInteger(a.v) && (a.v as number) >= 0 && (a.v as number) <= 1000 ? { t: 'move', v: a.v as number } : null
  },
  legal: (s, seat, a) => !s.result && s.active[seat] && (a.t === 'pick') === !s.pattern,
  apply: (s, seat, a) => (a.t === 'pick' ? { ...s, ply: s.ply + 1, pattern: a.pattern, at: HOLES[a.pattern][0] } : step(s, axisOf(s, seat), a.v)),

  timeout: (s) => s,
  dropOut: (s, seat) => ({ ...s, ply: s.ply + 1, active: s.active.map((on, i) => on && i !== seat), result: s.result ?? { winner: null, reason: 'forfeit' } }),
  view: (s, seat) => ({ ...s, seat }),

  quiet: (before, after, a) => a.t === 'move' && before.ply === after.ply,
  follow: (v, seat, a) => (a.t === 'move' && rules.legal(v, seat, a) ? { ...rules.apply(v, seat, a), seat: v.seat } : v),
}
