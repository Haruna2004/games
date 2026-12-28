import { describe, expect, it } from 'vitest'
import type { Level } from '../../../kit/lib/settings'
import { rng } from '../../../kit/render/thread'
import { bestSow } from '../src/bot/search'
import { SEEDS, movesOf, rules, sow, type State } from './game'

const start = (starter = 0) => rules.newGame([true, true], starter)
const total = (s: State) => s.pits.reduce((n, v) => n + v, 0) + s.stores[0] + s.stores[1]
const match = (a: Level, b: Level, games: number) => {
  const rand = rng(9)
  const wins = [0, 0]
  for (let g = 0; g < games; g++) {
    let s = start(g % 2)
    while (!s.result) {
      s = rules.apply(s, s.turn, bestSow(rules.view(s, s.turn), s.turn ? b : a, rand, 15))
      expect(total(s)).toBe(SEEDS)
    }
    if (s.result.winner !== null) wins[s.result.winner]++
  }
  return wins
}

describe('ayo', () => {
  it('sows round the board and skips the pit it came from', () => {
    expect(sow(Array(12).fill(4), 2).pits).toEqual([4, 4, 0, 5, 5, 5, 5, 4, 4, 4, 4, 4])
    const big = Array(12).fill(1)
    big[0] = 12
    expect(sow(big, 0).pits[0]).toBe(0)
    expect(sow(big, 0).sown).toHaveLength(12)
  })
  it('takes twos and threes backwards, only on the other side', () => {
    const m = sow([0, 0, 0, 0, 0, 3, 2, 1, 1, 5, 0, 0], 5) // ends on 8, making 3, 2, 2
    expect([m.took, m.n]).toEqual([[8, 7, 6], 7])
    expect(sow([1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 4], 0).n).toBe(0) // own side
    expect(sow([0, 0, 0, 0, 0, 2, 5, 1, 4, 0, 0, 0], 5)).toMatchObject({ took: [7], n: 2 }) // stops at the 6
  })
  it('never takes everything they have', () => {
    expect(sow([1, 0, 0, 0, 0, 2, 1, 1, 0, 0, 0, 0], 5)).toMatchObject({ took: [], n: 0 })
  })
  it('must feed an empty side if it can', () => {
    const pits = [1, 0, 0, 0, 2, 1, 0, 0, 0, 0, 0, 0]
    expect(movesOf(pits, 0)).toEqual([4, 5])
  })
  it('ends when nobody can be fed, and each keeps their side', () => {
    const near: State = { ...start(), pits: [0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0], stores: [22, 24], turn: 1 }
    expect(total(rules.apply(near, 1, { t: 'sow', i: 6 }))).toBe(SEEDS)
    // the last seed makes a two, but taking it would leave nothing, so it stays with its side
    const last: State = { ...start(), pits: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1], stores: [23, 23], turn: 1 }
    const end = rules.apply(last, 1, { t: 'sow', i: 11 })
    expect([end.stores, end.result]).toEqual([[25, 23], { winner: 0, reason: 'blocked' }])
  })
  it('refuses empty pits, their pits and nonsense', () => {
    expect(rules.legal(start(), 0, { t: 'sow', i: 7 })).toBe(false)
    expect(rules.legal(start(), 1, { t: 'sow', i: 7 })).toBe(false)
    for (const bad of [null, {}, { t: 'sow', i: 12 }, { t: 'sow', i: '1' }]) expect(rules.parse(bad)).toBeNull()
  })
  it('each level beats the one below', () => {
    const [m, e] = match('medium', 'easy', 20)
    expect(m).toBeGreaterThan(e * 3)
    const [h, k] = match('hard', 'medium', 16)
    expect(h).toBeGreaterThan(k * 1.5)
  }, 40_000)
})
