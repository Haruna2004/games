import { describe, expect, it } from 'vitest'
import { DECK, apply, isLegal, newGame, viewFor, type Rand } from '../../shared/game'
import { chooseMove, type Level } from './search'

const seeded = (seed: number): Rand => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646

function match(levels: Level[], seed: number, budget = 0) {
  const rand = seeded(seed)
  let g = newGame(levels.map(() => true), seed % levels.length, rand)
  let n = 0
  while (!g.result) {
    const a = chooseMove(viewFor(g, g.turn), levels[g.turn], rand, budget)
    expect(isLegal(g, a)).toBe(true)
    g = apply(g, a)
    if (++n > 600) throw new Error('game never ended')
  }
  expect([...g.hands.flat(), ...g.market, ...g.pile].sort((a, b) => a - b)).toEqual(DECK.map((c) => c.id))
  return g.result.winner
}
const wins = (a: Level, b: Level, games: number, budget = 0) => {
  let w = 0
  for (let i = 1; i <= games; i++) if (match([a, b], i * 77, budget) === 0) w++
  return w / games
}

describe('bot', () => {
  it('always moves legally and every game ends, 2 to 4 players', () => {
    for (let i = 1; i <= 150; i++) match((['easy', 'medium', 'medium', 'easy'] as Level[]).slice(0, 2 + (i % 3)), i * 31)
  })
  it('medium beats easy', () => expect(wins('medium', 'easy', 400)).toBeGreaterThan(0.55))
  it('hard beats easy clearly', () => expect(wins('hard', 'easy', 60, 5)).toBeGreaterThan(0.6), 30_000)
})
