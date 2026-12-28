// Memory match: 12 pairs, face down. Find two alike and you go again. Alone, or up to four.
import { nextSeat, seatsOf, type Rand, type Rules, type Seat, type TableState, type TableView } from '../../../kit/shared/table'

export const PAIRS = 12
export const CARDS = PAIRS * 2

export type Action = { t: 'flip'; i: number }
interface Common extends TableState {
  deal: number // tells one shuffle from another
  owner: (Seat | null)[] // who found each card
  /** Turned up now. Two that don't match stay here until the next flip, so everyone gets a look. */
  open: number[]
  got: number[] // the pair just found
  tries: number // pairs turned over so far
}
export interface State extends Common {
  cards: number[] // what's on each: secret
}
export interface View extends Common, TableView {
  faces: (number | null)[] // only what can be seen
}

export const score = (s: Common, seat: Seat) => s.owner.filter((o) => o === seat).length / 2

function finish(s: State): State['result'] {
  const best = seatsOf(s.active).map((seat) => ({ seat, n: score(s, seat) })).sort((a, b) => b.n - a.n)
  if (best.length === 1) return { winner: best[0].seat, reason: 'cleared' }
  return best[0].n === best[1].n ? { winner: null, reason: 'draw' } : { winner: best[0].seat, reason: 'count' }
}

export const rules: Rules<State, Action, View> = {
  seats: 4,
  turnMs: 30_000,
  strikes: 3,

  newGame(active, starter, rand: Rand = Math.random) {
    const cards = Array.from({ length: CARDS }, (_, i) => i >> 1)
    for (let i = CARDS - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1))
      ;[cards[i], cards[j]] = [cards[j], cards[i]]
    }
    return { active, starter, turn: starter, ply: 0, result: null, deal: Math.floor(rand() * 1e9), cards, owner: Array(CARDS).fill(null), open: [], got: [], tries: 0 }
  },

  parse(o) {
    const a = o as Action | null
    return typeof a === 'object' && a?.t === 'flip' && Number.isInteger(a.i) && a.i >= 0 && a.i < CARDS ? { t: 'flip', i: a.i } : null
  },

  legal: (s, seat, a) => !s.result && s.turn === seat && s.active[seat] && s.owner[a.i] === null && !(s.open.length === 1 && s.open[0] === a.i),

  apply(s, seat, a) {
    const next: State = { ...s, ply: s.ply + 1, got: [] }
    if (s.open.length !== 1) return { ...next, open: [a.i] }
    const pair = [s.open[0], a.i]
    next.tries++
    if (s.cards[pair[0]] !== s.cards[pair[1]]) return { ...next, open: pair, turn: nextSeat(s.active, seat) }
    next.owner = s.owner.map((o, i) => (pair.includes(i) ? seat : o))
    next.open = []
    next.got = pair
    return next.owner.every((o) => o !== null) ? { ...next, result: finish(next) } : next
  },

  timeout: (s) => ({ ...s, ply: s.ply + 1, open: [], got: [], turn: nextSeat(s.active, s.turn) }),

  dropOut(s, seat, why) {
    if (s.result) return s
    const active = s.active.map((on, i) => on && i !== seat)
    const left = seatsOf(active)
    const next: State = { ...s, active, ply: s.ply + 1, got: [] }
    if (left.length < 2) return { ...next, result: { winner: left[0] ?? null, reason: why } }
    return s.turn === seat ? { ...next, open: [], turn: nextSeat(active, seat) } : next
  },

  view({ cards, ...s }, seat) {
    return { ...s, seat, faces: cards.map((c, i) => (s.owner[i] !== null || s.open.includes(i) ? c : null)) }
  },
}
