import { describe, expect, it } from 'vitest'
import { rng } from '../../../kit/render/thread'
import { best, easy, fits, lift, resume, rules, type Action, type State } from './game'

const start = (seed = 1) => rules.newGame([true], 0, rng(seed))
const count = (s: State) => s.stock.length + s.waste.length + s.piles.reduce((n, p) => n + p.down.length + p.up.length, 0) + s.homes.reduce((a, b) => a + b, 0)
const S = (r: number) => r - 1
const H = (r: number) => 13 + r - 1
const set = (o: Partial<State>): State => ({ ...start(), stock: [], waste: [], homes: [0, 0, 0, 0], piles: Array.from({ length: 7 }, () => ({ down: [], up: [] })), ...o })
const up = (...cols: number[][]) => Array.from({ length: 7 }, (_, i) => ({ down: [] as number[], up: cols[i] ?? [] }))

describe('solitaire', () => {
  it('deals 1 to 7 in the columns and 24 in the pile', () => {
    const s = start()
    expect(s.piles.map((p) => [p.down.length, p.up.length])).toEqual([0, 1, 2, 3, 4, 5, 6].map((n) => [n, 1]))
    expect([s.stock.length, count(s)]).toEqual([24, 52])
  })
  it('goes round the pile in the same order', () => {
    let s = start()
    const order = [...s.stock]
    for (let i = 0; i < 25; i++) s = rules.apply(s, 0, { t: 'draw' })
    expect([s.stock, s.waste]).toEqual([order, []])
  })
  it('red on black, one lower; kings on empty columns; homes in order', () => {
    const s = set({ piles: up([S(8)], [H(7), S(6)], [S(13)], []), homes: [5, 0, 0, 0] })
    expect(fits(s, lift(s, 'p1', 2)!, 'p0')).toBe(true)
    expect(fits(s, lift(s, 'p1', 1)!, 'p0')).toBe(false)
    expect(fits(s, lift(s, 'p1', 1)!, 'h0')).toBe(true)
    expect(fits(s, lift(s, 'p2', 1)!, 'p3')).toBe(true)
    expect(fits(s, lift(s, 'p0', 1)!, 'p3')).toBe(false)
  })
  it('turns over what was underneath', () => {
    const s = set({ piles: [{ down: [S(2)], up: [H(7)] }, { down: [], up: [S(8)] }, ...up().slice(2)] })
    expect(rules.apply(s, 0, { t: 'move', from: 'p0', n: 1, to: 'p1' }).piles[0]).toEqual({ down: [], up: [S(2)] })
  })
  it('a tap goes home first, and never shuffles a lone king about', () => {
    expect(best(set({ piles: up([S(1)], [H(2)]) }), 'p0', 1)).toBe('h0')
    expect(best(set({ piles: up([S(13)]) }), 'p0', 1)).toBeNull()
    expect(best(set({ waste: [S(13)] }), 'w', 1)).toBe('p0')
  })
  it('finishes itself once nothing is hidden', () => {
    let s = set({ piles: up([S(13), H(12)], [H(13)]), homes: [12, 11, 13, 13] })
    for (let a = easy(s); a; a = easy(s)) s = rules.apply(s, 0, a)
    expect(s.result).toEqual({ winner: 0, reason: 'cleared' })
  })
  it('never loses a card, whatever is played', () => {
    for (let seed = 1; seed < 15; seed++) {
      const rand = rng(seed)
      let s = start(seed)
      for (let i = 0; i < 300 && !s.result; i++) {
        const all: Action[] = [{ t: 'draw' }]
        for (const from of ['w', 'h0', 'h1', 'h2', 'h3', ...s.piles.map((_, k) => `p${k}`)]) for (let n = 1; n < 8; n++) for (const to of ['h0', 'h1', 'h2', 'h3', 'p0', 'p1', 'p2', 'p3', 'p4', 'p5', 'p6']) all.push({ t: 'move', from, n, to })
        const ok = all.filter((a) => rules.legal(s, 0, a))
        s = rules.apply(s, 0, ok[Math.floor(rand() * ok.length)])
        expect(resume(JSON.parse(JSON.stringify(s)))).toEqual(s)
      }
    }
  })
  it('refuses a broken pack', () => {
    const s = start()
    expect(resume({ ...s, stock: s.stock.slice(1) })).toBeNull()
    expect(resume({})).toBeNull()
    expect(rules.parse({ t: 'move', from: 'p9', n: 1, to: 'h0' })).toBeNull()
  })
})
