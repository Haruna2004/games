// Ludo with one die. Everything random happens in `apply`, so online the server rolls.
//   A six brings a piece out. A six, a capture or getting home gives another roll.
//   Three sixes in a row lose the turn. Pieces are safe on stars and on every start square.
//   You need the exact number to get home. First with all four home wins.
import { nextSeat, seatsOf, type Rand, type Rules, type Seat, type TableState, type TableView } from '../../../kit/shared/table'

export const PIECES = 4
export const LOOP = 52
export const BASE = -1
export const LANE = 51 // first square of the home lane
export const HOME = 56
export const STARS = [0, 8, 13, 21, 26, 34, 39, 47] // safe squares on the loop

export type Action = { t: 'roll' } | { t: 'move'; p: number }

export type Event =
  | { k: 'roll'; seat: Seat; n: number }
  | { k: 'stuck'; seat: Seat } // nothing to move
  | { k: 'three'; seat: Seat } // three sixes
  | { k: 'move'; seat: Seat; p: number; from: number; to: number }
  | { k: 'hit'; seat: Seat; p: number; from: number; by: Seat }
  | { k: 'home'; seat: Seat }
  | { k: 'out'; seat: Seat }

export interface State extends TableState {
  corner: number[] // which corner (and colour) each seat has
  pieces: number[][] // per seat: BASE, 0..50 on the loop from your own start, 51..55 home lane, HOME
  die: number | null // rolled and waiting to be used
  shown: number // the number on the die face
  sixes: number // in a row, this turn
  events: Event[] // what the last action did
}
export type View = State & TableView

/** Where a piece is on the loop, or -1 if it isn't on it. */
export const loopSquare = (corner: number, at: number) => (at >= 0 && at < LANE ? (corner * 13 + at) % LOOP : -1)

export const canMove = (at: number, die: number) => (at === BASE ? die === 6 : at !== HOME && at + die <= HOME)

export function movable(s: Pick<State, 'pieces' | 'die'>, seat: Seat): number[] {
  const { die } = s
  return die === null ? [] : s.pieces[seat].flatMap((at, p) => (canMove(at, die) ? [p] : []))
}

export const roll = (rand: Rand) => 1 + Math.floor(rand() * 6)

const pass = (s: State): State => ({ ...s, turn: nextSeat(s.active, s.turn), die: null, sixes: 0 })

export const rules: Rules<State, Action, View> = {
  seats: 4,
  turnMs: 30_000,
  strikes: 3,

  newGame(active, starter) {
    // two players sit opposite each other; more go round the board in order
    const seats = seatsOf(active)
    const rest = [1, 3] // empty seats get a corner too: someone may be waiting in one for the next game
    const corner = active.map((on, s) => (seats.length !== 2 ? s : on ? seats.indexOf(s) * 2 : rest.shift()!))
    return { active, starter, turn: starter, ply: 0, result: null, corner, pieces: active.map(() => Array(PIECES).fill(BASE)), die: null, shown: 6, sixes: 0, events: [] }
  },

  parse(o) {
    const a = o as Action | null
    if (typeof a !== 'object' || !a) return null
    if (a.t === 'roll') return { t: 'roll' }
    return a.t === 'move' && Number.isInteger(a.p) && a.p >= 0 && a.p < PIECES ? { t: 'move', p: a.p } : null
  },

  legal: (s, seat, a) => !s.result && s.turn === seat && s.active[seat] && (a.t === 'roll' ? s.die === null : movable(s, seat).includes(a.p)),

  apply(s, seat, a, rand = Math.random) {
    const ply = s.ply + 1
    if (a.t === 'roll') {
      const n = roll(rand)
      const sixes = n === 6 ? s.sixes + 1 : 0
      const rolled: State = { ...s, ply, die: n, shown: n, sixes, events: [{ k: 'roll', seat, n }] }
      if (sixes === 3) return pass({ ...rolled, events: [...rolled.events, { k: 'three', seat }] })
      if (movable(rolled, seat).length) return rolled
      const stuck: State = { ...rolled, events: [...rolled.events, { k: 'stuck', seat }] }
      return n === 6 ? { ...stuck, die: null } : pass(stuck)
    }

    const die = s.die!
    const pieces = s.pieces.map((row) => row.slice())
    const at = pieces[seat][a.p]
    const next = at === BASE ? 0 : at + die
    pieces[seat][a.p] = next
    const events: Event[] = [{ k: 'move', seat, p: a.p, from: at, to: next }]
    const square = loopSquare(s.corner[seat], next)
    if (square >= 0 && !STARS.includes(square))
      for (const foe of seatsOf(s.active))
        if (foe !== seat)
          pieces[foe].forEach((f, p) => {
            if (loopSquare(s.corner[foe], f) !== square) return
            pieces[foe][p] = BASE
            events.push({ k: 'hit', seat: foe, p, from: f, by: seat })
          })
    if (next === HOME) events.push({ k: 'home', seat })
    const moved: State = { ...s, ply, pieces, die: null, events }
    if (pieces[seat].every((v) => v === HOME)) return { ...moved, result: { winner: seat, reason: 'home' } }
    return die === 6 || events.length > 1 ? moved : pass(moved)
  },

  // too slow: the die is thrown and a piece moved for you
  timeout(s, rand = Math.random) {
    const rolled = s.die === null ? rules.apply(s, s.turn, { t: 'roll' }, rand) : s
    if (rolled.die === null) return rolled
    const furthest = movable(rolled, rolled.turn).sort((a, b) => rolled.pieces[rolled.turn][b] - rolled.pieces[rolled.turn][a])[0]
    const moved = rules.apply(rolled, rolled.turn, { t: 'move', p: furthest }, rand)
    return s.die === null ? { ...moved, events: [...rolled.events, ...moved.events] } : moved
  },

  dropOut(s, seat, why) {
    const active = s.active.map((on, i) => on && i !== seat)
    const pieces = s.pieces.map((row, i) => (i === seat ? row.map(() => BASE) : row))
    const next: State = { ...s, active, pieces, ply: s.ply + 1, events: [{ k: 'out', seat }] }
    const left = seatsOf(active)
    if (left.length < 2) return { ...next, result: { winner: left[0] ?? null, reason: why } }
    return s.turn === seat ? pass(next) : next
  },

  view: (s, seat) => ({ ...s, seat }),
}
