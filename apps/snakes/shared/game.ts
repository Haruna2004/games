// Snakes and ladders. Everyone starts on square 1. A six rolls again. You need the exact number to finish.
import { nextSeat, seatsOf, type Rand, type Rules, type Seat, type TableState, type TableView } from '../../../kit/shared/table'

export const LAST = 100
// laid out so no two of them touch
export const LADDERS: Record<number, number> = { 3: 18, 6: 28, 23: 59, 31: 51, 48: 96, 69: 89, 88: 93 }
export const SNAKES: Record<number, number> = { 17: 5, 41: 19, 52: 32, 63: 25, 81: 61, 83: 34, 91: 71 }

export type Action = { t: 'roll' }
export type Event =
  | { k: 'roll'; seat: Seat; n: number }
  | { k: 'walk'; seat: Seat; from: number; to: number }
  | { k: 'climb' | 'slide'; seat: Seat; from: number; to: number }
  | { k: 'stay'; seat: Seat } // needed a smaller number
  | { k: 'out'; seat: Seat }

export interface State extends TableState {
  at: number[] // each seat's square
  shown: number // the die
  events: Event[] // what the last roll did
}
export type View = State & TableView

export const rules: Rules<State, Action, View> = {
  seats: 4,
  turnMs: 25_000,
  strikes: 3,

  newGame: (active, starter) => ({ active, starter, turn: starter, ply: 0, result: null, at: active.map(() => 1), shown: 6, events: [] }),

  parse: (o) => (typeof o === 'object' && (o as Action | null)?.t === 'roll' ? { t: 'roll' } : null),

  legal: (s, seat) => !s.result && s.turn === seat && s.active[seat],

  apply(s, seat, _, rand: Rand = Math.random) {
    const n = 1 + Math.floor(rand() * 6)
    const from = s.at[seat]
    const to = from + n
    const events: Event[] = [{ k: 'roll', seat, n }]
    const again = n === 6 ? seat : nextSeat(s.active, seat)
    const next: State = { ...s, ply: s.ply + 1, shown: n, turn: again, events }
    if (to > LAST) {
      events.push({ k: 'stay', seat })
      return next
    }
    events.push({ k: 'walk', seat, from, to })
    const end = LADDERS[to] ?? SNAKES[to] ?? to
    if (end !== to) events.push({ k: end > to ? 'climb' : 'slide', seat, from: to, to: end })
    next.at = s.at.map((v, i) => (i === seat ? end : v))
    return end === LAST ? { ...next, result: { winner: seat, reason: 'home' } } : next
  },

  timeout: (s, rand) => rules.apply(s, s.turn, { t: 'roll' }, rand), // thrown for you

  dropOut(s, seat, why) {
    const active = s.active.map((on, i) => on && i !== seat)
    const left = seatsOf(active)
    const next: State = { ...s, active, ply: s.ply + 1, events: [{ k: 'out', seat }] }
    if (left.length < 2) return { ...next, result: { winner: left[0] ?? null, reason: why } }
    return s.turn === seat ? { ...next, turn: nextSeat(active, seat) } : next
  },

  view: (s, seat) => ({ ...s, seat }),
}
