// Tic-tac-toe. Whoever starts plays X.
import { nextSeat, type Rules, type Seat, type TableState, type TableView } from '../../../kit/shared/table'

export type Action = { t: 'put'; i: number }

export interface State extends TableState {
  board: (Seat | null)[] // 9 squares, row by row
  last: number | null
}
export type View = State & TableView

export const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]]
export const winLine = (b: (Seat | null)[]) => LINES.find(([x, y, z]) => b[x] !== null && b[x] === b[y] && b[x] === b[z]) ?? null
export const free = (b: (Seat | null)[]) => b.flatMap((v, i) => (v === null ? [i] : []))
export const isX = (s: { starter: Seat }, seat: Seat) => seat === s.starter

export const rules: Rules<State, Action, View> = {
  seats: 2,
  turnMs: 45_000,
  strikes: 1,

  newGame: (active, starter) => ({ active, starter, turn: starter, ply: 0, result: null, board: Array(9).fill(null), last: null }),

  parse(o) {
    const a = o as Action | null
    return typeof a === 'object' && a?.t === 'put' && Number.isInteger(a.i) && a.i >= 0 && a.i < 9 ? { t: 'put', i: a.i } : null
  },

  legal: (s, seat, a) => !s.result && s.turn === seat && s.active[seat] && s.board[a.i] === null,

  apply(s, seat, a) {
    const board = s.board.slice()
    board[a.i] = seat
    const next: State = { ...s, board, last: a.i, ply: s.ply + 1, turn: nextSeat(s.active, seat) }
    if (winLine(board)) return { ...next, result: { winner: seat, reason: 'three' } }
    return free(board).length ? next : { ...next, result: { winner: null, reason: 'draw' } }
  },

  timeout: (s) => rules.dropOut(s, s.turn, 'timeout'),
  dropOut: (s, seat, why) => (s.result ? s : { ...s, ply: s.ply + 1, result: { winner: nextSeat(s.active, seat), reason: why } }),
  view: (s, seat) => ({ ...s, seat }),
}
