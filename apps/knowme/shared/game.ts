// Do you know me. One answers about themselves, the other guesses what they said. Then the other way round.
import { nextSeat, type Rand, type Rules, type Seat, type TableState, type TableView } from '../../../kit/shared/table'
import { QUESTIONS } from './questions'

export const ROUNDS = 10
const SKIPS = 2 // each

export type Action = { t: 'pick'; n: number } | { t: 'skip' }
/** A finished round. Null: they were too slow. */
export interface Round {
  q: number
  about: Seat
  said: number | null
  guess: number | null
}
interface Common extends TableState {
  phase: 'answer' | 'guess'
  about: Seat // who this question is about
  q: number
  skips: [number, number] // left
  log: Round[]
}
export interface State extends Common {
  said: number | null // secret until the guess is in
  deck: number[] // questions still to come
}
export interface View extends Common, TableView {
  said: number | null // yours only
}

export const knew = (r: Round) => r.said !== null && r.said === r.guess
/** Right guesses about the other one. */
export const score = (log: Round[], seat: Seat) => log.filter((r) => r.about !== seat && knew(r)).length

function close(s: State, guess: number | null): State {
  const log = [...s.log, { q: s.q, about: s.about, said: s.said, guess }]
  const about = nextSeat(s.active, s.about)
  const [q, ...deck] = s.deck
  const next: State = { ...s, log, ply: s.ply + 1, phase: 'answer', about, turn: about, said: null, q, deck }
  if (log.length < ROUNDS) return next
  const [a, b] = [score(log, 0), score(log, 1)]
  return { ...next, result: a === b ? { winner: null, reason: 'draw' } : { winner: a > b ? 0 : 1, reason: 'count' } }
}

export const rules: Rules<State, Action, View> = {
  seats: 2,
  turnMs: 60_000,
  strikes: 2,

  newGame(active, starter, rand: Rand = Math.random) {
    const all = QUESTIONS.map((_, i) => i)
    for (let i = all.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1))
      ;[all[i], all[j]] = [all[j], all[i]]
    }
    const [q, ...deck] = all.slice(0, ROUNDS + 1 + SKIPS * 2)
    return { active, starter, turn: starter, ply: 0, result: null, phase: 'answer', about: starter, q, said: null, skips: [SKIPS, SKIPS], log: [], deck }
  },

  parse(o) {
    const a = o as Action | null
    if (typeof a !== 'object' || !a) return null
    if (a.t === 'skip') return { t: 'skip' }
    return a.t === 'pick' && Number.isInteger(a.n) && a.n >= 0 && a.n < 4 ? { t: 'pick', n: a.n } : null
  },

  legal: (s, seat, a) => !s.result && s.turn === seat && (a.t === 'pick' || (s.phase === 'answer' && s.skips[seat] > 0)),

  apply(s, seat, a) {
    if (a.t === 'skip') {
      const [q, ...deck] = s.deck
      const skips: [number, number] = [s.skips[0], s.skips[1]]
      skips[seat]--
      return { ...s, ply: s.ply + 1, q, deck, skips }
    }
    if (s.phase === 'answer') return { ...s, ply: s.ply + 1, phase: 'guess', said: a.n, turn: nextSeat(s.active, seat) }
    return close(s, a.n)
  },

  timeout: (s) => close(s, null),
  dropOut: (s, seat, why) => (s.result ? s : { ...s, ply: s.ply + 1, result: { winner: nextSeat(s.active, seat), reason: why } }),
  view: ({ deck: _, said, ...s }, seat) => ({ ...s, seat, said: seat === s.about ? said : null }),
}
