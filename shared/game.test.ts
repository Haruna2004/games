import { describe, expect, it } from 'vitest'
import {
  DECK, apply, dropOut, fits, handPoints, isLegal, newGame, playable, viewFor, type GameState, type Shape,
} from './game'

const id = (shape: Shape | 'whot', n = 20, skip = 0) => DECK.filter((c) => c.shape === shape && c.n === n)[skip].id
const seq = (seed = 1) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646

/** A game with chosen hands; the top card is circle 7 unless told otherwise. */
function setup(hands: number[][], over: Partial<GameState> = {}): GameState {
  const pile = over.pile ?? [id('circle', 7)]
  const used = new Set([...hands.flat(), ...pile])
  const active = [0, 1, 2, 3].map((i) => i < hands.length)
  return {
    active, hands: [0, 1, 2, 3].map((i) => hands[i] ?? []), pile,
    market: DECK.map((c) => c.id).filter((c) => !used.has(c)),
    turn: 0, starter: 0, called: null, pick: 0, ply: 0, events: [], result: null, ...over,
  }
}
const all = (s: GameState) => [...s.hands.flat(), ...s.market, ...s.pile].sort((a, b) => a - b)
const FILL = [id('square', 13), id('square', 11), id('cross', 13)]

describe('deck', () => {
  it('has the 54 real cards', () => {
    const count = (s: string) => DECK.filter((c) => c.shape === s).length
    expect(DECK).toHaveLength(54)
    expect(['circle', 'triangle', 'cross', 'square', 'star', 'whot'].map(count)).toEqual([12, 12, 9, 9, 7, 5])
  })
})

describe('deal', () => {
  it('gives five each, a plain first card, and loses nothing', () => {
    for (let i = 1; i < 200; i++) {
      const g = newGame([true, false, true, true], 1, seq(i))
      expect(g.hands.map((h) => h.length)).toEqual([5, 0, 5, 5])
      expect([1, 2, 8, 14, 20]).not.toContain(DECK[g.pile[0]].n)
      expect(all(g)).toEqual(DECK.map((c) => c.id))
      expect(g.turn).toBe(2) // seat 1 is empty
    }
  })
})

describe('matching', () => {
  it('follows shape, number, or Whot', () => {
    const s = setup([[], []])
    expect(fits(s, id('circle', 3))).toBe(true)
    expect(fits(s, id('star', 7))).toBe(true)
    expect(fits(s, id('star', 4))).toBe(false)
    expect(fits(s, id('whot'))).toBe(true)
  })
  it('needs a shape with a Whot, then only that shape or another Whot', () => {
    const s = setup([[id('whot'), ...FILL], [id('star', 4)]])
    expect(isLegal(s, { t: 'play', card: id('whot') })).toBe(false)
    const g = apply(s, { t: 'play', card: id('whot'), shape: 'star' })
    expect(g.called).toBe('star')
    expect(fits(g, id('star', 4))).toBe(true)
    expect(fits(g, id('circle', 7))).toBe(false)
    expect(fits(g, id('whot', 20, 1))).toBe(true)
    expect(apply({ ...g, hands: [g.hands[0], [id('star', 4), id('star', 3)], [], []] }, { t: 'play', card: id('star', 4) }).called).toBeNull()
  })
  it('ignores illegal plays and cards you do not hold', () => {
    const s = setup([[id('star', 4)], FILL])
    expect(apply(s, { t: 'play', card: id('star', 4) })).toBe(s)
    expect(apply(s, { t: 'play', card: id('circle', 3) })).toBe(s)
  })
})

describe('special cards', () => {
  it('1 holds on: play again', () => {
    expect(apply(setup([[id('circle', 1), ...FILL], FILL]), { t: 'play', card: id('circle', 1) }).turn).toBe(0)
  })
  it('2 stacks and can be passed on, but only with a 2', () => {
    let g = setup([[id('circle', 2), FILL[0]], [id('star', 2), id('circle', 3), id('whot'), id('circle', 5)], [FILL[1]]])
    g = apply(g, { t: 'play', card: id('circle', 2) })
    expect(g.pick).toBe(2)
    expect(playable(g, g.hands[1])).toEqual([id('star', 2)])
    g = apply(g, { t: 'play', card: id('star', 2) })
    expect(g.pick).toBe(4)
    g = apply(g, { t: 'draw' })
    expect(g.hands[2]).toHaveLength(5)
    expect(g.pick).toBe(0)
    expect(g.turn).toBe(0)
  })
  it('5 is a plain card', () => {
    const g = apply(setup([[id('circle', 5), FILL[0]], [FILL[1]]]), { t: 'play', card: id('circle', 5) })
    expect([g.pick, g.turn]).toEqual([0, 1])
  })
  it('8 skips the next player', () => {
    const card = id('circle', 8)
    expect(apply(setup([[card, FILL[0]], [FILL[1]], [FILL[2]]]), { t: 'play', card }).turn).toBe(2)
    expect(apply(setup([[card, FILL[0]], [FILL[1]]]), { t: 'play', card }).turn).toBe(0)
  })
  it('14 sends everyone else to market and you go again', () => {
    const g = apply(setup([[id('circle', 14), FILL[0]], [FILL[1]], [FILL[2]]]), { t: 'play', card: id('circle', 14) })
    expect(g.hands.map((h) => h.length)).toEqual([1, 2, 2, 0])
    expect(g.turn).toBe(0)
  })
})

describe('ending', () => {
  it('first empty hand wins on a plain card', () => {
    const g = apply(setup([[id('circle', 5)], FILL]), { t: 'play', card: id('circle', 5) })
    expect(g.result).toEqual({ winner: 0, reason: 'empty', totals: [0, 37, 0, 0] })
    expect(apply(g, { t: 'draw' })).toBe(g)
  })
  it('a special last card does its job, then its player goes to market', () => {
    const finish = (card: number, seats: number) =>
      apply(setup([[card], ...FILL.slice(0, seats - 1).map((c) => [c])]), { t: 'play', card, shape: 'star' })
    const look = (g: GameState) => [g.result, g.turn, g.pick, g.hands.map((h) => h.length)]
    expect(look(finish(id('circle', 1), 2))).toEqual([null, 1, 0, [1, 1, 0, 0]])
    expect(look(finish(id('circle', 2), 2))).toEqual([null, 1, 2, [1, 1, 0, 0]])
    expect(look(finish(id('circle', 8), 3))).toEqual([null, 2, 0, [1, 1, 1, 0]])
    expect(look(finish(id('circle', 14), 3))).toEqual([null, 1, 0, [1, 2, 2, 0]])
    expect(finish(id('whot'), 2)).toMatchObject({ result: null, turn: 1, called: 'star' })
    expect(finish(id('circle', 1), 2).events.at(-1)).toMatchObject({ k: 'draw', seat: 0, n: 1, why: 'closer' })
  })
  it('going for a closer can finish the market', () => {
    const s = setup([[id('circle', 1)], [id('star', 8)]], { market: [id('circle', 4)] })
    expect(apply(s, { t: 'play', card: id('circle', 1) }).result).toMatchObject({ winner: 0, reason: 'count' })
  })
  it('market finished: lowest count wins, stars double, ties draw', () => {
    expect(handPoints([id('star', 8), id('whot')])).toBe(36)
    const s = setup([[id('circle', 3)], [id('star', 4)]], { market: [id('circle', 4)] })
    expect(apply(s, { t: 'draw' }).result).toEqual({ winner: 0, reason: 'count', totals: [7, 8, 0, 0] })
    const tie = setup([[id('circle', 4)], [id('star', 4)]], { market: [id('triangle', 4)] })
    expect(apply(tie, { t: 'draw' }).result).toMatchObject({ winner: null, reason: 'draw' })
  })
  it('a short market gives what it has', () => {
    const s = setup([[FILL[0]], [FILL[1]]], { market: [id('circle', 4)], pick: 4 })
    expect(apply(s, { t: 'draw' }).events[0]).toMatchObject({ n: 1 })
  })
})

describe('leaving', () => {
  it('returns the cards, clears their penalty, and the last one in wins', () => {
    const s = setup([[FILL[0]], [FILL[1]], [FILL[2]]], { pick: 2 })
    const g = dropOut(s, 0)
    expect([g.turn, g.pick, g.result]).toEqual([1, 0, null])
    expect(all(g)).toEqual(all(s))
    expect(dropOut(g, 2).result).toMatchObject({ winner: 1, reason: 'forfeit' })
  })
})

describe('view', () => {
  it("never carries another player's cards or the market", () => {
    const v = viewFor(newGame([true, true, true], 0, seq(5)), 1)
    expect(v.hands).toBeNull()
    expect(v).not.toHaveProperty('market')
    expect([v.hand.length, v.marketCount]).toEqual([5, 38])
    expect(viewFor(newGame([true, true], 0), null).hand).toEqual([])
  })
})
