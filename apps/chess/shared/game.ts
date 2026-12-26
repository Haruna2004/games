// Chess as a table game. The starter plays white.
import { nextSeat, type Result, type Rules, type Seat, type TableState } from '../../../kit/shared/table'
import { attacked, clonePosition, deadMaterial, inCheck, kingSquare, legalMoves, make, positionKey, startPosition, to, type Position, type Side } from './engine'

export type Action =
  | { t: 'move'; m: number }
  | { t: 'draw' } // offers a draw, or takes the one on offer
  | { t: 'resign' }

export interface State extends TableState {
  pos: Position
  last: number | null // the last move
  took: number // the piece it captured, 0 if none
  offer: Seat | null // who has a draw on the table
  seen: string[] // positions since the last capture or pawn move
}
/** Nothing is hidden in chess, but there's no need to send the repetition list. */
export type View = Omit<State, 'seen'> & { seat: Seat | null }

export const sideOf = (s: { starter: Seat }, seat: Seat): Side => (seat === s.starter ? 1 : -1)
export const checked = (p: Position) => inCheck(p)
export { attacked, kingSquare }

const other = (s: State, seat: Seat) => nextSeat(s.active, seat)
const end = (s: State, result: Result): State => ({ ...s, result, offer: null })

function judge(s: State): Result | null {
  const p = s.pos
  if (!legalMoves(p).length) return inCheck(p) ? { winner: other(s, s.turn), reason: 'mate' } : { winner: null, reason: 'stalemate' }
  if (deadMaterial(p.board)) return { winner: null, reason: 'material' }
  if (p.half >= 100) return { winner: null, reason: 'fifty' }
  const now = s.seen[s.seen.length - 1]
  if (s.seen.filter((k) => k === now).length >= 3) return { winner: null, reason: 'repetition' }
  return null
}

export const rules: Rules<State, Action, View> = {
  seats: 2,
  turnMs: 180_000,
  strikes: 1, // run out of time once and the game is lost

  newGame(active, starter) {
    const pos = startPosition()
    return { active, starter, turn: starter, ply: 0, result: null, pos, last: null, took: 0, offer: null, seen: [positionKey(pos)] }
  },

  parse(o) {
    const a = o as Action | null
    if (typeof a !== 'object' || !a) return null
    if (a.t === 'draw' || a.t === 'resign') return { t: a.t }
    return a.t === 'move' && Number.isInteger(a.m) && a.m >= 0 && a.m < 1 << 15 ? { t: 'move', m: a.m } : null
  },

  legal(s, seat, a) {
    if (s.result || !s.active[seat]) return false
    if (a.t === 'resign') return true
    if (a.t === 'draw') return s.offer !== seat
    return seat === s.turn && legalMoves(s.pos).includes(a.m)
  },

  apply(s, seat, a) {
    if (a.t === 'resign') return end({ ...s, ply: s.ply + 1 }, { winner: other(s, seat), reason: 'resign' })
    if (a.t === 'draw') {
      if (s.offer !== null) return end({ ...s, ply: s.ply + 1 }, { winner: null, reason: 'agreed' })
      return { ...s, offer: seat } // not a turn, so ply stays put
    }
    const pos = clonePosition(s.pos)
    const piece = pos.board[to(a.m)]
    const enPassant = to(a.m) === pos.ep && Math.abs(pos.board[a.m & 63]) === 1
    make(pos, a.m)
    const key = positionKey(pos)
    const next: State = {
      ...s, pos, last: a.m, took: enPassant ? -s.pos.side : piece, ply: s.ply + 1, turn: other(s, seat),
      offer: s.offer === seat ? seat : null, // moving on turns down their offer, not your own
      seen: pos.half === 0 ? [key] : [...s.seen, key],
    }
    const result = judge(next)
    return result ? end(next, result) : next
  },

  timeout: (s) => rules.dropOut(s, s.turn, 'timeout'),
  dropOut: (s, seat, why) => (s.result ? s : end({ ...s, ply: s.ply + 1 }, { winner: other(s, seat), reason: why })),

  view: ({ seen: _, ...s }, seat) => ({ ...s, seat }),
}
