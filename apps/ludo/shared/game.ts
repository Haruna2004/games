// Ludo with two dice. Everything random happens in `apply`, so online the server rolls.
//   Each die moves one piece: the same one or two different ones, in the order you like.
//   Every six brings a piece out. A double six gives another roll once both dice are used.
//   Pieces are safe on stars and on every start square.
//   You need the exact number to get home. First with all four home wins.
import { nextSeat, seatsOf, type Rules, type Seat, type TableState, type TableView } from '../../../kit/shared/table'

export const PIECES = 4
export const LOOP = 52
export const BASE = -1
export const LANE = 51 // first square of the home lane
export const HOME = 56
export const STARS = [0, 8, 13, 21, 26, 34, 39, 47] // safe squares on the loop

export type Action = { t: 'roll' } | { t: 'move'; p: number; d: number } // d = the die to use

export type Event =
  | { k: 'roll'; seat: Seat; dice: number[] }
  | { k: 'stuck'; seat: Seat; dice: number[] } // nothing can move with these
  | { k: 'move'; seat: Seat; p: number; from: number; to: number }
  | { k: 'hit'; seat: Seat; p: number; from: number; by: Seat }
  | { k: 'home'; seat: Seat }
  | { k: 'out'; seat: Seat }

export interface State extends TableState {
  corner: number[] // which corner (and colour) each seat has
  pieces: number[][] // per seat: BASE, 0..50 on the loop from your own start, 51..55 home lane, HOME
  dice: number[] // rolled and still to be used
  shown: number[] // the faces of both dice
  again: boolean // double six: roll again after these
  events: Event[] // what the last action did
}
export type View = State & TableView

/** Where a piece is on the loop, or -1 if it isn't on it. */
export const loopSquare = (corner: number, at: number) => (at >= 0 && at < LANE ? (corner * 13 + at) % LOOP : -1)

export const canMove = (at: number, die: number) => (at === BASE ? die === 6 : at !== HOME && at + die <= HOME)

/** Pieces that can move with this die. */
export const movable = (s: Pick<State, 'pieces'>, seat: Seat, die: number): number[] => s.pieces[seat].flatMap((at, p) => (canMove(at, die) ? [p] : []))
/** Dice left that something can move with, each number once, biggest first. */
export const usable = (s: Pick<State, 'pieces' | 'dice'>, seat: Seat): number[] => [...new Set(s.dice)].filter((d) => movable(s, seat, d).length).sort((a, b) => b - a)

/** After a roll or a move: carry on, roll again, or on to the next player. */
function settle(s: State): State {
  if (s.dice.length && usable(s, s.turn).length) return s
  const events: Event[] = s.dice.length ? [...s.events, { k: 'stuck', seat: s.turn, dice: s.dice }] : s.events
  return { ...s, events, dice: [], again: false, turn: s.again ? s.turn : nextSeat(s.active, s.turn) }
}

export const rules: Rules<State, Action, View> = {
  seats: 4,
  turnMs: 30_000,
  strikes: 3,

  newGame(active, starter) {
    // two players sit opposite each other; more go round the board in order
    const seats = seatsOf(active)
    const rest = [1, 3] // empty seats get a corner too: someone may be waiting in one for the next game
    const corner = active.map((on, s) => (seats.length !== 2 ? s : on ? seats.indexOf(s) * 2 : rest.shift()!))
    return { active, starter, turn: starter, ply: 0, result: null, corner, pieces: active.map(() => Array(PIECES).fill(BASE)), dice: [], shown: [6, 6], again: false, events: [] }
  },

  parse(o) {
    const a = o as Action | null
    if (typeof a !== 'object' || !a) return null
    if (a.t === 'roll') return { t: 'roll' }
    return a.t === 'move' && Number.isInteger(a.p) && a.p >= 0 && a.p < PIECES && Number.isInteger(a.d) && a.d >= 1 && a.d <= 6 ? { t: 'move', p: a.p, d: a.d } : null
  },

  legal: (s, seat, a) => !s.result && s.turn === seat && s.active[seat] && (a.t === 'roll' ? !s.dice.length : s.dice.includes(a.d) && movable(s, seat, a.d).includes(a.p)),

  apply(s, seat, a, rand = Math.random) {
    const ply = s.ply + 1
    if (a.t === 'roll') {
      const dice = [0, 0].map(() => 1 + Math.floor(rand() * 6))
      return settle({ ...s, ply, dice, shown: dice, again: dice[0] + dice[1] === 12, events: [{ k: 'roll', seat, dice }] })
    }

    const pieces = s.pieces.map((row) => row.slice())
    const at = pieces[seat][a.p]
    const next = at === BASE ? 0 : at + a.d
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
    const dice = s.dice.filter((_, i) => i !== s.dice.indexOf(a.d))
    const moved: State = { ...s, ply, pieces, dice, events }
    if (pieces[seat].every((v) => v === HOME)) return { ...moved, result: { winner: seat, reason: 'home' } }
    return settle(moved)
  },

  // too slow: the dice are thrown and pieces moved for you, the furthest first
  timeout(s, rand = Math.random) {
    let next = s.dice.length ? s : rules.apply(s, s.turn, { t: 'roll' }, rand)
    const events = s.dice.length ? [] : [...next.events]
    while (next.dice.length && !next.result) {
      const [d] = usable(next, s.turn)
      const row = next.pieces[s.turn]
      const p = movable(next, s.turn, d).sort((a, b) => row[b] - row[a])[0]
      next = rules.apply(next, s.turn, { t: 'move', p, d }, rand)
      events.push(...next.events)
    }
    return { ...next, ply: s.ply + 1, events }
  },

  dropOut(s, seat, why) {
    const active = s.active.map((on, i) => on && i !== seat)
    const pieces = s.pieces.map((row, i) => (i === seat ? row.map(() => BASE) : row))
    const next: State = { ...s, active, pieces, ply: s.ply + 1, events: [{ k: 'out', seat }] }
    const left = seatsOf(active)
    if (left.length < 2) return { ...next, result: { winner: left[0] ?? null, reason: why } }
    return s.turn === seat ? { ...next, dice: [], again: false, turn: nextSeat(active, seat) } : next
  },

  // rooms saved when Ludo had one die
  revive(old) {
    if ('dice' in old) return old
    const { die, shown, ...s } = old as unknown as Omit<State, 'dice' | 'shown'> & { die: number | null; shown: number }
    return { ...s, dice: die === null ? [] : [die], shown: [shown, 6], again: false, events: [] }
  },

  view: (s, seat) => ({ ...s, seat }),
}
