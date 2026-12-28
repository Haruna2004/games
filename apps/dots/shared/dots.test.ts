import { describe, expect, it } from 'vitest'
import type { Level } from '../../../kit/lib/settings'
import { rng } from '../../../kit/render/thread'
import { chains, chooseLine } from '../src/bot/choose'
import { BOXES, BOXES_OF, LINES, across, down, rules, score, type State } from './game'

const start = (n = 2) => rules.newGame([0, 1, 2, 3].map((i) => i < n), 0)
const play = (s: State, ...lines: number[]) => lines.reduce((x, i) => rules.apply(x, x.turn, { t: 'line', i }), s)
const match = (a: Level, b: Level, games: number) => {
  const rand = rng(5)
  let [x, y] = [0, 0]
  for (let g = 0; g < games; g++) {
    let s = rules.newGame([true, true, false, false], g % 2)
    while (!s.result) s = rules.apply(s, s.turn, chooseLine(rules.view(s, s.turn), s.turn ? b : a, rand, 60))
    if (s.result.winner === 0) x++
    else if (s.result.winner === 1) y++
  }
  return [x, y]
}

describe('dots and boxes', () => {
  it('every line belongs to one or two boxes', () => {
    expect(BOXES_OF).toHaveLength(LINES)
    expect(BOXES_OF.flat()).toHaveLength(BOXES * 4)
  })
  it('closing a box keeps the turn and scores; one line can close two', () => {
    let s = play(start(), across(0, 0), across(1, 0), down(0, 0))
    expect(s.turn).toBe(1)
    s = play(s, down(0, 1))
    expect([s.turn, score(s, 1), s.won]).toEqual([1, 1, [0]])
    s = play(start(), across(0, 0), across(1, 0), down(0, 0), across(0, 1), across(1, 1), down(0, 2), down(0, 1))
    expect(s.won).toEqual([0, 1])
  })
  it('refuses drawn lines, wrong turns and nonsense', () => {
    const s = play(start(), 3)
    expect(rules.legal(s, 1, { t: 'line', i: 3 })).toBe(false)
    expect(rules.legal(s, 0, { t: 'line', i: 4 })).toBe(false)
    for (const bad of [null, {}, { t: 'line', i: LINES }, { t: 'line', i: -1 }, { t: 'line', i: 0.5 }]) expect(rules.parse(bad)).toBeNull()
  })
  it('two can never draw: there are 25 boxes', () => {
    let s = start()
    while (!s.result) s = rules.timeout(s)
    expect(s.result.reason).toBe('count')
    expect(score(s, 0) + score(s, 1)).toBe(BOXES)
  })
  it('the rest play on when someone leaves', () => {
    const s = rules.dropOut(start(3), 0, 'forfeit')
    expect([s.result, s.turn]).toEqual([null, 1])
    expect(rules.dropOut(s, 1, 'forfeit').result).toEqual({ winner: 2, reason: 'forfeit' })
  })
  it('sees chains and loops', () => {
    const b = Array(LINES).fill(true)
    for (const i of [down(0, 1), down(0, 2)]) b[i] = false // 3 boxes, walled in at both ends: ends have 3 sides
    expect(chains(b).map((c) => c.n)).toEqual([1])
    const ring = Array(LINES).fill(true)
    for (const i of [down(0, 1), down(1, 1), across(1, 0), across(1, 1)]) ring[i] = false
    expect(chains(ring)).toMatchObject([{ n: 4, loop: true }])
  })
  it('each level beats the one below', () => {
    const [m, e] = match('medium', 'easy', 30)
    expect(m).toBeGreaterThan(e * 3)
    const [h, k] = match('hard', 'medium', 24)
    expect(h).toBeGreaterThan(k * 2)
  }, 40_000)
})
