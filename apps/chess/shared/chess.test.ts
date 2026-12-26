import { describe, expect, it } from 'vitest'
import { K, P, Q, legalMoves, make, move, startPosition, unmake, type Position } from './engine'
import { rules, type State } from './game'

const sq = (n: string) => (8 - Number(n[1])) * 64 / 8 + n.charCodeAt(0) - 97
const mv = (s: string, p = 0) => move(sq(s.slice(0, 2)), sq(s.slice(2)), p)
function fen(f: string): Position {
  const [rows, side, castle, ep] = f.split(' ')
  const board = [...rows.replaceAll('/', '')].flatMap((c) => (/\d/.test(c) ? Array(Number(c)).fill(0) : [('pnbrqk'.indexOf(c.toLowerCase()) + 1) * (c === c.toLowerCase() ? -1 : 1)]))
  return { board, side: side === 'w' ? 1 : -1, castle: [...'KQkq'].reduce((n, c, i) => n | (castle.includes(c) ? 1 << i : 0), 0), ep: ep === '-' ? -1 : sq(ep), half: 0 }
}
function perft(p: Position, d: number): number {
  if (!d) return 1
  let n = 0
  for (const m of legalMoves(p)) {
    const u = make(p, m)
    n += perft(p, d - 1)
    unmake(p, m, u)
  }
  return n
}
const play = (...moves: string[]) => moves.reduce<State>((s, m) => {
  const a = { t: 'move', m: mv(m) } as const
  expect(rules.legal(s, s.turn, a), m).toBe(true)
  return rules.apply(s, s.turn, a)
}, rules.newGame([true, true], 0))

describe('chess moves', () => {
  // published perft counts: castling, en passant, promotions, pins and checks all have to be right
  it.each([
    ['rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -', 3, 8902],
    ['r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq -', 3, 97862],
    ['8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - -', 4, 43238],
    ['r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq -', 3, 9467],
    ['rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ -', 3, 62379],
  ])('%s', (f, d, n) => expect(perft(fen(f), d)).toBe(n), 30_000)

  it('undoes moves exactly', () => {
    const p = fen('r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq -')
    const before = structuredClone(p)
    perft(p, 2)
    expect(p).toEqual(before)
  })
})

describe('chess game', () => {
  it("ends on fool's mate", () => {
    const s = play('f2f3', 'e7e5', 'g2g4', 'd8h4')
    expect(s.result).toEqual({ winner: 1, reason: 'mate' })
    expect(rules.legal(s, 0, { t: 'resign' })).toBe(false)
  })
  it('draws on the third repetition', () => {
    const back = ['g1f3', 'g8f6', 'f3g1', 'f6g8']
    expect(play(...back).result).toBeNull()
    expect(play(...back, ...back).result).toEqual({ winner: null, reason: 'repetition' })
  })
  it('spots stalemate and dead positions', () => {
    const base = rules.newGame([true, true], 0)
    const stale = rules.apply({ ...base, pos: fen('7k/8/5KQ1/8/8/8/8/8 w - -') }, 0, { t: 'move', m: mv('f6f7') })
    expect(stale.result).toEqual({ winner: null, reason: 'stalemate' })
    const bare = rules.apply({ ...base, pos: fen('8/8/8/8/8/4k3/4P3/K7 b - -'), turn: 1 }, 1, { t: 'move', m: mv('e3e2') })
    expect(bare.result?.reason).toBe('material')
  })
  it('offers, takes and turns down a draw', () => {
    let s = play('e2e4')
    s = rules.apply(s, 0, { t: 'draw' })
    expect(s.offer).toBe(0)
    expect(rules.legal(s, 0, { t: 'draw' })).toBe(false)
    expect(rules.apply(s, 1, { t: 'draw' }).result?.reason).toBe('agreed')
    expect(rules.apply(s, 1, { t: 'move', m: mv('e7e5') }).offer).toBeNull()
  })
  it('resigning works out of turn, and gives the win away', () => {
    const s = play('e2e4')
    expect(rules.legal(s, 0, { t: 'resign' })).toBe(true)
    expect(rules.apply(s, 0, { t: 'resign' }).result).toEqual({ winner: 1, reason: 'resign' })
  })
  it('rejects nonsense from the wire', () => {
    for (const bad of [null, 3, {}, { t: 'move' }, { t: 'move', m: 1.5 }, { t: 'move', m: -1 }]) expect(rules.parse(bad)).toBeNull()
    expect(rules.legal(rules.newGame([true, true], 0), 0, { t: 'move', m: mv('e2e5') })).toBe(false)
    expect(rules.legal(rules.newGame([true, true], 0), 0, { t: 'move', m: mv('e2e4', Q) })).toBe(false)
  })
  it('starts with white on the right squares', () => {
    const p = startPosition()
    expect([p.board[sq('e1')], p.board[sq('e8')], p.board[sq('a2')]]).toEqual([K, -K, P])
  })
})
