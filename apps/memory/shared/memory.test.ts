import { describe, expect, it } from 'vitest'
import type { Level } from '../../../kit/lib/settings'
import { rng } from '../../../kit/render/thread'
import { makeRecall } from '../src/bot/recall'
import { CARDS, PAIRS, rules, score, type State } from './game'

const start = (n = 2, seed = 1) => rules.newGame([0, 1, 2, 3].map((i) => i < n), 0, rng(seed))
const twin = (s: State, i: number) => s.cards.findIndex((c, k) => k !== i && c === s.cards[i])
const stranger = (s: State, i: number) => s.cards.findIndex((c, k) => c !== s.cards[i] && s.owner[k] === null)
const flip = (s: State, ...at: number[]) => at.reduce((x, i) => rules.apply(x, x.turn, { t: 'flip', i }), s)
const match = (a: Level, b: Level, games: number) => {
  const wins = [0, 0]
  for (let g = 0; g < games; g++) {
    const rand = rng(g + 1)
    let s = rules.newGame([true, true, false, false], g % 2, rand)
    const bots = [makeRecall(rand), makeRecall(rand)]
    while (!s.result) {
      const v = rules.view(s, s.turn)
      bots[0].watch(v, a)
      bots[1].watch(v, b)
      s = rules.apply(s, s.turn, bots[s.turn].choose(v, s.turn ? b : a))
    }
    if (s.result.winner !== null) wins[s.result.winner]++
  }
  return wins
}

describe('memory', () => {
  it('two of everything', () => {
    const { cards } = start()
    for (let f = 0; f < PAIRS; f++) expect(cards.filter((c) => c === f)).toHaveLength(2)
  })
  it('a pair is yours and you go again; a miss stays up for a look and passes the turn', () => {
    const s = start()
    const hit = flip(s, 0, twin(s, 0))
    expect([hit.turn, score(hit, 0), hit.open]).toEqual([0, 1, []])
    const miss = flip(s, 0, stranger(s, 0))
    expect([miss.turn, miss.open.length, miss.tries]).toEqual([1, 2, 1])
    expect(flip(miss, 0).open).toEqual([0]) // the next flip turns them back
  })
  it('never shows a card that is face down', () => {
    const s = flip(start(), 3)
    const v = rules.view(s, 1)
    expect('cards' in v).toBe(false)
    expect(v.faces.filter((f) => f !== null)).toEqual([s.cards[3]])
  })
  it('refuses the same card twice, found cards and nonsense', () => {
    const s = start()
    expect(rules.legal(flip(s, 0), 0, { t: 'flip', i: 0 })).toBe(false)
    expect(rules.legal(flip(s, 0, twin(s, 0)), 0, { t: 'flip', i: 0 })).toBe(false)
    for (const bad of [null, {}, { t: 'flip', i: CARDS }, { t: 'flip' }]) expect(rules.parse(bad)).toBeNull()
  })
  it('alone: it ends when everything is found, and counts the tries', () => {
    let s = start(1)
    while (!s.result) {
      const i = s.owner.indexOf(null)
      s = flip(s, i, twin(s, i))
    }
    expect([s.result, s.tries]).toEqual([{ winner: 0, reason: 'cleared' }, PAIRS])
  })
  it('each level beats the one below', () => {
    const [m, e] = match('medium', 'easy', 200)
    expect(m).toBeGreaterThan(e * 1.3)
    const [h, k] = match('hard', 'medium', 200)
    expect(h).toBeGreaterThan(k * 1.3)
  })
})
