import { describe, expect, it } from 'vitest'
import { LADDERS, LAST, SNAKES, rules, type State } from './game'

const die = (n: number) => () => (n - 0.5) / 6
const start = (over: Partial<State> = {}): State => ({ ...rules.newGame([true, true, false, false], 0), ...over })
const roll = (s: State, n: number) => rules.apply(s, s.turn, { t: 'roll' }, die(n))

describe('snakes and ladders', () => {
  it('has a sound board: ladders go up, snakes go down, and none leads into another', () => {
    const ways = [...Object.entries(LADDERS), ...Object.entries(SNAKES)].map(([a, b]) => [Number(a), b])
    const ends = ways.flat()
    expect(new Set(ends).size).toBe(ends.length)
    for (const [a, b] of Object.entries(LADDERS)) expect(b).toBeGreaterThan(Number(a))
    for (const [a, b] of Object.entries(SNAKES)) expect(b).toBeLessThan(Number(a))
    for (const [a, b] of ways) expect(Math.ceil(a / 10)).not.toBe(Math.ceil(b / 10)) // never flat
    expect(ends.every((n) => n > 1 && n < LAST)).toBe(true)
  })
  it('walks, climbs and slides', () => {
    const up = roll(start(), 2)
    expect([up.at[0], up.turn, up.events.at(-1)?.k]).toEqual([18, 1, 'climb'])
    const down = roll(start({ at: [13, 1, 1, 1] }), 4)
    expect([down.at[0], down.events.at(-1)?.k]).toEqual([5, 'slide'])
  })
  it('rolls again on a six', () => expect(roll(start(), 6).turn).toBe(0))
  it('needs the exact number', () => {
    const s = roll(start({ at: [97, 1, 1, 1] }), 5)
    expect([s.at[0], s.turn, s.result]).toEqual([97, 1, null])
    expect(roll(start({ at: [97, 1, 1, 1] }), 3).result).toEqual({ winner: 0, reason: 'home' })
  })
  it('goes on when someone leaves', () => {
    const s = rules.dropOut(rules.newGame([true, true, true, false], 0), 0, 'forfeit')
    expect([s.turn, s.result]).toEqual([1, null])
    expect(rules.dropOut(s, 2, 'forfeit').result?.winner).toBe(1)
  })
  it('always ends, in a sensible time', () => {
    const lengths = Array.from({ length: 400 }, () => {
      let s = rules.newGame([true, true, false, false], 0)
      while (!s.result && s.ply < 5000) s = rules.apply(s, s.turn, { t: 'roll' })
      expect(s.result?.reason).toBe('home')
      return s.ply
    }).sort((a, b) => a - b)
    expect(lengths[200]).toBeGreaterThan(20)
    expect(lengths[200]).toBeLessThan(90)
  })
})
