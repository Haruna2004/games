import { describe, expect, it } from 'vitest'
import { rng } from '../../../kit/render/thread'
import { ROUNDS, rules, score, type State } from './game'
import { QUESTIONS } from './questions'

const start = () => rules.newGame([true, true], 0, rng(3))
const pick = (s: State, ...ns: number[]) => ns.reduce((x, n) => rules.apply(x, x.turn, { t: 'pick', n }), s)

describe('do you know me', () => {
  it('every question has four different answers, and none is asked twice', () => {
    for (const { q, a } of QUESTIONS) expect([q, new Set(a).size, a.every(Boolean)]).toEqual([q, 4, true])
    expect(new Set(QUESTIONS.map((x) => x.q)).size).toBe(QUESTIONS.length)
  })
  it('one answers, the other guesses, then it turns round', () => {
    let s = pick(start(), 2)
    expect([s.turn, s.phase, s.about]).toEqual([1, 'guess', 0])
    s = pick(s, 2)
    expect([s.turn, s.phase, s.about, score(s.log, 1)]).toEqual([1, 'answer', 1, 1])
  })
  it('the guesser never sees the answer before guessing', () => {
    const s = pick(start(), 3)
    expect(rules.view(s, 1).said).toBeNull()
    expect(rules.view(s, null).said).toBeNull()
    expect(rules.view(s, 0).said).toBe(3)
    expect(JSON.stringify(rules.view(s, 1))).not.toContain('deck')
  })
  it('two skips each, only for your own question', () => {
    let s = start()
    const first = s.q
    s = rules.apply(s, 0, { t: 'skip' })
    expect([s.q !== first, s.turn, s.skips]).toEqual([true, 0, [1, 2]])
    s = rules.apply(s, 0, { t: 'skip' })
    expect(rules.legal(s, 0, { t: 'skip' })).toBe(false)
    expect(rules.legal(pick(s, 1), 1, { t: 'skip' })).toBe(false)
  })
  it('ten questions, five about each, and the best guesser wins', () => {
    let s = start()
    while (!s.result) s = pick(s, 0, s.about === 0 ? 0 : 1) // seat 1 always knows, seat 0 never does
    expect(s.log).toHaveLength(ROUNDS)
    expect([score(s.log, 0), score(s.log, 1), s.result.winner]).toEqual([0, 5, 1])
  })
  it('too slow: that question is lost, the game goes on', () => {
    const s = rules.timeout(start())
    expect([s.log.length, s.about, s.result]).toEqual([1, 1, null])
    expect(rules.timeout(pick(start(), 1)).log[0]).toMatchObject({ said: 1, guess: null })
  })
  it('refuses nonsense', () => {
    for (const bad of [null, {}, { t: 'pick', n: 4 }, { t: 'pick', n: '0' }]) expect(rules.parse(bad)).toBeNull()
  })
})
