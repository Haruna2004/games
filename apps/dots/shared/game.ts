// Dots and boxes on a 5 by 5 cloth. Close a box and it's yours, and you go again.
import { nextSeat, seatsOf, type Rules, type Seat, type TableState, type TableView } from '../../../kit/shared/table'

export const N = 5
export const BOXES = N * N
const ACROSS = N * (N + 1)
export const LINES = ACROSS * 2

// lines are numbered across first, row by row, then down, row by row
export const across = (r: number, c: number) => r * N + c
export const down = (r: number, c: number) => ACROSS + r * (N + 1) + c
/** Where a line starts, in dots, and which way it goes. */
export const lineAt = (i: number) => (i < ACROSS ? { r: Math.floor(i / N), c: i % N, flat: true } : { r: Math.floor((i - ACROSS) / (N + 1)), c: (i - ACROSS) % (N + 1), flat: false })

export const SIDES = Array.from({ length: BOXES }, (_, b) => {
  const [r, c] = [Math.floor(b / N), b % N]
  return [across(r, c), across(r + 1, c), down(r, c), down(r, c + 1)]
})
/** The one or two boxes each line belongs to. */
export const BOXES_OF = Array.from({ length: LINES }, (_, i) => SIDES.flatMap((s, b) => (s.includes(i) ? [b] : [])))

export type Action = { t: 'line'; i: number }
export interface State extends TableState {
  lines: (Seat | null)[]
  boxes: (Seat | null)[]
  last: number | null
  won: number[] // boxes the last line closed
}
export type View = State & TableView

export const score = (s: State, seat: Seat) => s.boxes.filter((b) => b === seat).length

function finish(s: State): State['result'] {
  const best = seatsOf(s.active).map((seat) => ({ seat, n: score(s, seat) })).sort((a, b) => b.n - a.n)
  return best.length > 1 && best[0].n === best[1].n ? { winner: null, reason: 'draw' } : { winner: best[0].seat, reason: 'count' }
}

export const rules: Rules<State, Action, View> = {
  seats: 4,
  turnMs: 45_000,
  strikes: 2,

  newGame: (active, starter) => ({ active, starter, turn: starter, ply: 0, result: null, lines: Array(LINES).fill(null), boxes: Array(BOXES).fill(null), last: null, won: [] }),

  parse(o) {
    const a = o as Action | null
    return typeof a === 'object' && a?.t === 'line' && Number.isInteger(a.i) && a.i >= 0 && a.i < LINES ? { t: 'line', i: a.i } : null
  },

  legal: (s, seat, a) => !s.result && s.turn === seat && s.active[seat] && s.lines[a.i] === null,

  apply(s, seat, a) {
    const lines = s.lines.map((v, i) => (i === a.i ? seat : v))
    const won = BOXES_OF[a.i].filter((b) => SIDES[b].every((i) => lines[i] !== null))
    const boxes = s.boxes.map((v, b) => (won.includes(b) ? seat : v))
    const next: State = { ...s, lines, boxes, won, last: a.i, ply: s.ply + 1, turn: won.length ? seat : nextSeat(s.active, seat) }
    return boxes.every((b) => b !== null) ? { ...next, result: finish(next) } : next
  },

  // a line is drawn for you
  timeout(s, rand = Math.random) {
    const open = s.lines.flatMap((v, i) => (v === null ? [i] : []))
    return rules.apply(s, s.turn, { t: 'line', i: open[Math.floor(rand() * open.length)] })
  },

  dropOut(s, seat, why) {
    if (s.result) return s
    const active = s.active.map((on, i) => on && i !== seat)
    const left = seatsOf(active)
    const next: State = { ...s, active, ply: s.ply + 1, won: [], last: null }
    if (left.length < 2) return { ...next, result: { winner: left[0] ?? null, reason: why } }
    return s.turn === seat ? { ...next, turn: nextSeat(active, seat) } : next
  },

  view: (s, seat) => ({ ...s, seat }),
}
