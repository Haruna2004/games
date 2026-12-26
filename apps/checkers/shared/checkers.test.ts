import { describe, expect, it } from 'vitest'
import { bestHop } from '../src/bot/search'
import { hop, hops, rules, startPosition, type Position, type Side, type State } from './game'

const board = (men: Record<number, number>) => Array.from({ length: 64 }, (_, i) => men[i] ?? 0)
const pos = (men: Record<number, number>, side: Side = 1): Position => ({ board: board(men), side, chain: null })
const from = (p: Position): State => ({ ...rules.newGame([true, true], 0), pos: p, turn: p.side === 1 ? 0 : 1 })
/** Whole turns, a multiple jump counting as one: the way published counts are made. */
function perft(p: Position, d: number): number {
  if (!d) return 1
  let n = 0
  for (const h of hops(p)) {
    const q = hop(p, h)
    n += perft(q, q.side === p.side ? d : d - 1)
  }
  return n
}

describe('checkers moves', () => {
  it.each([[1, 7], [2, 49], [3, 302], [4, 1469], [5, 7361], [6, 36768], [7, 179740]])('matches the known count at depth %i', (d, n) => expect(perft(startPosition(), d)).toBe(n), 30_000)
  it('must jump when it can', () => expect(hops(pos({ 44: 1, 35: -1, 62: 1 }))).toEqual([[44, 26]]))
  it('men never go back, kings do', () => {
    expect(hops(pos({ 35: 1 })).map((h) => h[1]).sort()).toEqual([26, 28])
    expect(hops(pos({ 35: 2 }))).toHaveLength(4)
  })
  it('keeps jumping with the same piece', () => {
    let s = from(pos({ 53: 1, 44: -1, 26: -1, 1: -1, 62: 1 }))
    s = rules.apply(s, 0, { t: 'hop', from: 53, to: 35 })
    expect([s.turn, s.pos.chain]).toEqual([0, 35])
    expect(rules.legal(s, 0, { t: 'hop', from: 62, to: 55 })).toBe(false)
    s = rules.apply(s, 0, { t: 'hop', from: 35, to: 17 })
    expect([s.turn, s.path]).toEqual([1, [53, 35, 17]])
  })
  it('stops when crowned, even if more jumps are there', () => {
    const p = hop(pos({ 17: 1, 10: -1, 12: -1 }), [17, 3])
    expect([p.board[3], p.side, p.chain]).toEqual([2, -1, null])
  })
})

describe('checkers game', () => {
  it('wins by clearing or blocking', () => {
    expect(rules.apply(from(pos({ 35: 1, 26: -1 })), 0, { t: 'hop', from: 35, to: 17 }).result).toEqual({ winner: 0, reason: 'cleared' })
    // the man on 40 is stuck behind 49 and 58
    expect(rules.apply(from(pos({ 40: -1, 49: 1, 58: 1, 62: 1 })), 0, { t: 'hop', from: 62, to: 53 }).result).toEqual({ winner: 0, reason: 'blocked' })
  })
  it('draws on the third repetition', () => {
    let s = from(pos({ 62: 2, 1: -2 }))
    for (const [a, b] of [[62, 55], [1, 8], [55, 62], [8, 1], [62, 55], [1, 8], [55, 62], [8, 1], [62, 55]]) if (!s.result) s = rules.apply(s, s.turn, { t: 'hop', from: a, to: b })
    expect(s.result).toEqual({ winner: null, reason: 'repetition' })
  })
  it('offers, takes and turns down a draw; resigns', () => {
    const s = rules.apply(rules.newGame([true, true], 0), 0, { t: 'draw' })
    expect(rules.apply(s, 1, { t: 'draw' }).result?.reason).toBe('agreed')
    expect(rules.apply(s, 1, { t: 'resign' }).result).toEqual({ winner: 0, reason: 'resign' })
  })
  it('rejects nonsense', () => {
    for (const bad of [null, {}, { t: 'hop' }, { t: 'hop', from: 0, to: 64 }, { t: 'hop', from: 1.5, to: 3 }]) expect(rules.parse(bad)).toBeNull()
  })
})

describe('checkers computer', () => {
  const quick = { depth: 5, ms: 60, noise: 0, blunder: 0 }
  it('sees a double jump coming', () => {
    // 44 -> 35 would give away two men for one; anything else is fine
    const p = pos({ 44: 1, 46: 1, 60: 1, 26: -1, 17: -1, 3: -1 })
    expect(bestHop(p, 'hard', Math.random, quick)).not.toEqual([44, 35])
  })
  it('hard beats easy, and every game ends', () => {
    let wins = 0
    for (let g = 0; g < 10; g++) {
      let s = rules.newGame([true, true], g % 2)
      while (!s.result) {
        const [a, b] = s.turn === 0 ? bestHop(s.pos, 'hard', Math.random, { ...quick, ms: 10 }) : bestHop(s.pos, 'easy')
        s = rules.apply(s, s.turn, { t: 'hop', from: a, to: b })
      }
      wins += Number(s.result.winner === 0)
    }
    expect(wins).toBeGreaterThanOrEqual(8)
  }, 30_000)
})
