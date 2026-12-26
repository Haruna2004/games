import { describe, expect, it } from 'vitest'
import type { Level } from '../../../kit/lib/settings'
import { chooseMove } from '../src/bot/choose'
import { rules, type State } from './game'

const start = (starter = 0) => rules.newGame([true, true], starter)
const play = (...at: number[]) => at.reduce<State>((s, i) => rules.apply(s, s.turn, { t: 'put', i }), start())
const match = (a: Level, b: Level, n: number) => {
  const r = { a: 0, b: 0, draw: 0 }
  for (let g = 0; g < n; g++) {
    let s = start(g % 2)
    while (!s.result) s = rules.apply(s, s.turn, chooseMove(rules.view(s, s.turn), s.turn ? b : a))
    r[s.result.winner === null ? 'draw' : s.result.winner ? 'b' : 'a']++
  }
  return r
}

describe('tic-tac-toe', () => {
  it('wins with three in a row, draws when full', () => {
    expect(play(0, 3, 1, 4, 2).result).toEqual({ winner: 0, reason: 'three' })
    expect(play(0, 1, 2, 4, 3, 5, 7, 6, 8).result).toEqual({ winner: null, reason: 'draw' })
    expect(play(0, 1, 2, 3, 4, 5, 7, 6, 8).result?.reason).toBe('three') // on the very last square
  })
  it('refuses taken squares, wrong turns and nonsense', () => {
    const s = play(4)
    expect(rules.legal(s, 1, { t: 'put', i: 4 })).toBe(false)
    expect(rules.legal(s, 0, { t: 'put', i: 0 })).toBe(false)
    for (const bad of [null, {}, { t: 'put', i: 9 }, { t: 'put', i: 0.5 }, { t: 'put' }]) expect(rules.parse(bad)).toBeNull()
  })
  it('running out of time loses', () => expect(rules.timeout(play(4)).result).toEqual({ winner: 0, reason: 'timeout' }))
  it('hard never loses, and hard against itself always draws', () => {
    expect(match('hard', 'medium', 60).b).toBe(0)
    expect(match('hard', 'easy', 60).b).toBe(0)
    expect(match('hard', 'hard', 10).draw).toBe(10)
  })
  it('medium beats easy', () => {
    const r = match('medium', 'easy', 300)
    expect(r.a).toBeGreaterThan(r.b * 1.5)
  })
})
