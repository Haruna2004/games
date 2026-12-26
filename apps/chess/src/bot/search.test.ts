import { describe, expect, it } from 'vitest'
import { legalMoves, make, startPosition, type Position } from '../../shared/engine'
import { bestMove } from './search'

const pos = (rows: string, side: 1 | -1 = 1): Position => ({
  board: [...rows.replaceAll('/', '')].flatMap((c) => (/\d/.test(c) ? Array(Number(c)).fill(0) : [('pnbrqk'.indexOf(c.toLowerCase()) + 1) * (c === c.toLowerCase() ? -1 : 1)])),
  side, castle: 0, ep: -1, half: 0,
})

describe('chess computer', () => {
  it.each(['medium', 'hard'] as const)('%s finds mate in one', (level) => {
    const p = pos('6k1/5ppp/8/8/8/8/8/R5K1')
    make(p, bestMove(p, level))
    expect(legalMoves(p)).toHaveLength(0)
  })
  it('hard finds mate in two', () => {
    const p = pos('7k/8/8/8/8/8/R7/1R4K1')
    for (let i = 0; i < 3 && legalMoves(p).length; i++) make(p, i % 2 ? legalMoves(p)[0] : bestMove(p, 'hard'))
    expect(legalMoves(p)).toHaveLength(0)
  })
  it('takes a free queen', () => {
    const p = pos('k7/8/8/3q4/8/8/8/K2R4')
    expect(bestMove(p, 'medium')).toBe(59 | (27 << 6))
  })
  it('hard beats easy', () => {
    const p = startPosition()
    const quick = { depth: 3, ms: 60, noise: 0, blunder: 0 }
    let i = 0
    for (; i < 160 && legalMoves(p).length; i++) make(p, p.side === 1 ? bestMove(p, 'hard', Math.random, quick) : bestMove(p, 'easy'))
    const material = p.board.reduce((n, v) => n + Math.sign(v) * [0, 1, 3, 3, 5, 9, 0][Math.abs(v)], 0)
    expect(legalMoves(p).length === 0 || material > 5).toBe(true)
  }, 30_000)
})
