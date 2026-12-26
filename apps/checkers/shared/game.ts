// Checkers (English draughts, 8 x 8). Whoever starts plays the dark men, from the bottom of the board.
//   Men step and jump forwards; kings go both ways, one square at a time.
//   If you can jump you must, and you keep jumping while you can. Reaching the far row crowns a man and ends the turn.
// One action is one hop, so a multiple jump is several actions by the same player.
import { nextSeat, type Result, type Rules, type Seat, type TableState, type TableView } from '../../../kit/shared/table'

export type Side = 1 | -1 // 1 = the starter, moving up
export type Hop = readonly [number, number]
export type Action =
  | { t: 'hop'; from: number; to: number }
  | { t: 'draw' } // offers a draw, or takes the one on offer
  | { t: 'resign' }

/** The part the computer needs. */
export interface Position {
  board: number[] // 64 squares, top row first: 1 man, 2 king, negative for the other side
  side: Side
  chain: number | null // mid-jump: only this one may move
}

export interface State extends TableState {
  pos: Position
  path: number[] // squares visited this turn, or last turn once it's over
  took: number | null // square just captured on
  offer: Seat | null
  quiet: number // turns since a capture or a man's move
  seen: string[]
}
export type View = Omit<State, 'seen'> & TableView

export const QUIET_MAX = 80 // 40 turns each
export const sideOf = (s: { starter: Seat }, seat: Seat): Side => (seat === s.starter ? 1 : -1)

export const startPosition = (): Position => ({
  board: Array.from({ length: 64 }, (_, i) => (((i >> 3) + i) & 1 ? (i < 24 ? -1 : i >= 40 ? 1 : 0) : 0)),
  side: 1,
  chain: null,
})

// for every square, the four diagonals: [next square, the one after] or -1
const at = (r: number, c: number) => (r >= 0 && r < 8 && c >= 0 && c < 8 ? r * 8 + c : -1)
const DIAGONALS = Array.from({ length: 64 }, (_, i) => [[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([y, x]) => [at((i >> 3) + y, (i & 7) + x), at((i >> 3) + 2 * y, (i & 7) + 2 * x)]))

function add(p: Position, i: number, jumps: boolean, out: Hop[]) {
  const v = p.board[i] * p.side
  if (v <= 0) return
  // the first two diagonals go up, the last two down
  for (let d = v === 2 || p.side === 1 ? 0 : 2, end = v === 2 || p.side === -1 ? 4 : 2; d < end; d++) {
    const [near, far] = DIAGONALS[i][d]
    if (near < 0) continue
    if (jumps) {
      if (far >= 0 && p.board[near] * p.side < 0 && !p.board[far]) out.push([i, far])
    } else if (!p.board[near]) out.push([i, near])
  }
}

export const isJump = ([a, b]: Hop) => Math.abs(a - b) > 9

export function hops(p: Position): Hop[] {
  const out: Hop[] = []
  if (p.chain !== null) {
    add(p, p.chain, true, out)
    return out
  }
  for (let i = 0; i < 64; i++) add(p, i, true, out)
  if (!out.length) for (let i = 0; i < 64; i++) add(p, i, false, out)
  return out
}

export function hop(p: Position, h: Hop): Position {
  const [a, b] = h
  const board = p.board.slice()
  const crowned = board[a] === p.side && b >> 3 === (p.side === 1 ? 0 : 7)
  board[b] = crowned ? 2 * p.side : board[a]
  board[a] = 0
  if (isJump(h)) {
    board[(a + b) / 2] = 0
    if (!crowned) {
      const more: Position = { board, side: p.side, chain: b }
      if (hops(more).length) return more
    }
  }
  return { board, side: -p.side as Side, chain: null }
}

const key = (p: Position) => p.board.join('') + p.side
const other = (s: State, seat: Seat) => nextSeat(s.active, seat)
const end = (s: State, result: Result): State => ({ ...s, ply: s.ply + 1, result, offer: null })

export const rules: Rules<State, Action, View> = {
  seats: 2,
  turnMs: 90_000,
  strikes: 1, // run out of time once and the game is lost

  newGame(active, starter) {
    const pos = startPosition()
    return { active, starter, turn: starter, ply: 0, result: null, pos, path: [], took: null, offer: null, quiet: 0, seen: [key(pos)] }
  },

  parse(o) {
    const a = o as Action | null
    if (typeof a !== 'object' || !a) return null
    if (a.t === 'draw' || a.t === 'resign') return { t: a.t }
    const ok = (v: unknown) => Number.isInteger(v) && (v as number) >= 0 && (v as number) < 64
    return a.t === 'hop' && ok(a.from) && ok(a.to) ? { t: 'hop', from: a.from, to: a.to } : null
  },

  legal(s, seat, a) {
    if (s.result || !s.active[seat]) return false
    if (a.t === 'resign') return true
    if (a.t === 'draw') return s.offer !== seat
    return seat === s.turn && hops(s.pos).some(([x, y]) => x === a.from && y === a.to)
  },

  apply(s, seat, a) {
    if (a.t === 'resign') return end(s, { winner: other(s, seat), reason: 'resign' })
    if (a.t === 'draw') return s.offer !== null ? end(s, { winner: null, reason: 'agreed' }) : { ...s, offer: seat } // not a turn: ply stays put
    const h: Hop = [a.from, a.to]
    const pos = hop(s.pos, h)
    const goesOn = pos.chain !== null
    const calm = !isJump(h) && Math.abs(s.pos.board[a.from]) === 2
    const next: State = {
      ...s, pos, ply: s.ply + 1,
      turn: goesOn ? seat : other(s, seat),
      path: s.pos.chain !== null ? [...s.path, a.to] : [a.from, a.to],
      took: isJump(h) ? (a.from + a.to) / 2 : null,
      offer: s.offer === seat ? seat : null,
      quiet: calm ? s.quiet + 1 : 0,
      seen: calm ? [...s.seen, key(pos)] : [key(pos)],
    }
    if (goesOn) return next
    let result: Result | null = null
    if (!hops(pos).length) result = { winner: seat, reason: pos.board.some((v) => v * pos.side > 0) ? 'blocked' : 'cleared' }
    else if (next.quiet >= QUIET_MAX) result = { winner: null, reason: 'fifty' }
    else if (next.seen.filter((k) => k === key(pos)).length >= 3) result = { winner: null, reason: 'repetition' }
    return result ? { ...next, result, offer: null } : next
  },

  timeout: (s) => rules.dropOut(s, s.turn, 'timeout'),
  dropOut: (s, seat, why) => (s.result ? s : end(s, { winner: other(s, seat), reason: why })),
  view: ({ seen: _, ...s }, seat) => ({ ...s, seat }),
}
