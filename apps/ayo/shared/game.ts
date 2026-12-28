// Ayo, by the common Oware rules: sow one by one, take twos and threes from the other side, never starve them.
import { nextSeat, type Rules, type Seat, type TableState, type TableView } from '../../../kit/shared/table'

export const PITS = 12 // 0-5 belong to seat 0, 6-11 to seat 1, sown round in order
export const SEEDS = 48
export const TO_WIN = 25
const QUIET = 80 // turns without a capture before each side keeps what it has

export type Action = { t: 'sow'; i: number }
export interface Move {
  seat: Seat
  from: number
  sown: number[] // where each seed went, in order
  took: number[] // pits emptied
}
export interface State extends TableState {
  pits: number[]
  stores: [number, number]
  quiet: number
  before: number[] // the pits as they were, to show the last move
  last: Move | null
}
export type View = State & TableView

export const ownerOf = (i: number): Seat => (i < 6 ? 0 : 1)
const sideOf = (pits: number[], seat: Seat) => pits.slice(seat * 6, seat * 6 + 6)
const sum = (a: number[]) => a.reduce((n, v) => n + v, 0)

/** Sows a pit and works out what it takes. */
export function sow(pits: number[], from: number): { pits: number[]; sown: number[]; took: number[]; n: number } {
  const next = pits.slice()
  const sown: number[] = []
  let left = next[from]
  next[from] = 0
  for (let i = from; left; left--) {
    i = (i + 1) % PITS
    if (i === from) i = (i + 1) % PITS // the pit you sow from stays empty
    next[i]++
    sown.push(i)
  }
  const seat = ownerOf(from)
  const took: number[] = []
  for (let i = sown.at(-1) ?? from; ownerOf(i) !== seat && (next[i] === 2 || next[i] === 3); i--) {
    took.push(i)
    if (i % 6 === 0) break // the start of their side
  }
  const n = sum(took.map((i) => next[i]))
  // taking everything they have is not allowed: the seeds stay
  if (n && n === sum(sideOf(next, 1 - seat))) return { pits: next, sown, took: [], n: 0 }
  for (const i of took) next[i] = 0
  return { pits: next, sown, took, n }
}

/** The pits a player may sow: if the other side is empty, only ones that reach it. */
export function movesOf(pits: number[], seat: Seat): number[] {
  const own = [0, 1, 2, 3, 4, 5].map((i) => seat * 6 + i).filter((i) => pits[i])
  if (sum(sideOf(pits, 1 - seat))) return own
  return own.filter((i) => (i % 6) + pits[i] > 5)
}

/** Nothing more to play: each side keeps the seeds in front of it. */
function settle(s: State, reason: 'blocked' | 'fifty'): State {
  const stores: [number, number] = [s.stores[0] + sum(sideOf(s.pits, 0)), s.stores[1] + sum(sideOf(s.pits, 1))]
  const winner = stores[0] === stores[1] ? null : stores[0] > stores[1] ? 0 : 1
  return { ...s, stores, pits: Array(PITS).fill(0), result: { winner, reason: winner === null ? 'draw' : reason } }
}

export const rules: Rules<State, Action, View> = {
  seats: 2,
  turnMs: 60_000,
  strikes: 1,

  newGame: (active, starter) => ({ active, starter, turn: starter, ply: 0, result: null, pits: Array(PITS).fill(4), stores: [0, 0], quiet: 0, before: Array(PITS).fill(4), last: null }),

  parse(o) {
    const a = o as Action | null
    return typeof a === 'object' && a?.t === 'sow' && Number.isInteger(a.i) && a.i >= 0 && a.i < PITS ? { t: 'sow', i: a.i } : null
  },

  legal: (s, seat, a) => !s.result && s.turn === seat && movesOf(s.pits, seat).includes(a.i),

  apply(s, seat, a) {
    const { pits, sown, took, n } = sow(s.pits, a.i)
    const stores: [number, number] = [s.stores[0], s.stores[1]]
    stores[seat] += n
    const turn = nextSeat(s.active, seat)
    const next: State = { ...s, pits, stores, turn, ply: s.ply + 1, quiet: n ? 0 : s.quiet + 1, before: s.pits, last: { seat, from: a.i, sown, took } }
    if (stores[seat] >= TO_WIN) return { ...next, result: { winner: seat, reason: 'count' } }
    if (!movesOf(pits, turn).length) return settle(next, 'blocked')
    return next.quiet >= QUIET ? settle(next, 'fifty') : next
  },

  timeout: (s) => rules.dropOut(s, s.turn, 'timeout'),
  dropOut: (s, seat, why) => (s.result ? s : { ...s, ply: s.ply + 1, last: null, result: { winner: nextSeat(s.active, seat), reason: why } }),
  view: (s, seat) => ({ ...s, seat }),
}
