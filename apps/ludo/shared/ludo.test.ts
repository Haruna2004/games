import { describe, expect, it } from 'vitest'
import { chooseMove } from '../src/bot/choose'
import { BASE, HOME, STARS, loopSquare, movable, rules, type State } from './game'

const die = (...n: number[]) => () => (n.shift()! - 0.5) / 6
const two = (over: Partial<State> = {}): State => ({ ...rules.newGame([true, true, false, false], 0), ...over })
const set = (...rows: number[][]) => [...rows, ...Array(4 - rows.length).fill([BASE, BASE, BASE, BASE])]

describe('ludo', () => {
  it('seats two players opposite each other', () => {
    expect(two().corner).toEqual([0, 2, 1, 3])
    expect(rules.newGame([false, true, false, true], 1).corner).toEqual([1, 0, 3, 2])
    expect(rules.newGame([true, true, true, false], 0).corner.slice(0, 3)).toEqual([0, 1, 2])
  })
  it('needs a six to come out, and a six rolls again', () => {
    expect(rules.apply(two(), 0, { t: 'roll' }, die(4)).turn).toBe(1)
    let s = rules.apply(two(), 0, { t: 'roll' }, die(6))
    expect(movable(s, 0)).toEqual([0, 1, 2, 3])
    s = rules.apply(s, 0, { t: 'move', p: 2 })
    expect(s.pieces[0]).toEqual([BASE, BASE, 0, BASE])
    expect([s.turn, s.die]).toEqual([0, null])
  })
  it('loses the turn on a third six', () => {
    const s = rules.apply(two({ sixes: 2 }), 0, { t: 'roll' }, die(6))
    expect(s.turn).toBe(1)
    expect(s.die).toBeNull()
    expect(s.events.at(-1)?.k).toBe('three')
  })
  it('captures, sends home and rolls again, but not on a star', () => {
    // seat 1 sits in corner 2, 26 squares round: its 2 is loop square 28
    const s = rules.apply(two({ pieces: set([25, -1, -1, -1], [2, -1, -1, -1]), die: 3 }), 0, { t: 'move', p: 0 })
    expect(s.pieces[1][0]).toBe(BASE)
    expect(s.turn).toBe(0)
    const safe = rules.apply(two({ pieces: set([23, -1, -1, -1], [0, -1, -1, -1]), die: 3 }), 0, { t: 'move', p: 0 })
    expect(safe.pieces[1][0]).toBe(0)
    expect(safe.turn).toBe(1)
  })
  it('wants the exact number to finish, and four home wins', () => {
    expect(movable({ pieces: set([54, HOME, HOME, HOME]), die: 3 }, 0)).toEqual([])
    const s = rules.apply(two({ pieces: set([54, HOME, HOME, HOME]), die: 2 }), 0, { t: 'move', p: 0 })
    expect(s.result).toEqual({ winner: 0, reason: 'home' })
  })
  it('goes on without someone who leaves, until one is left', () => {
    let s: State = rules.newGame([true, true, true, false], 0)
    s = rules.dropOut(s, 0, 'forfeit')
    expect([s.turn, s.result]).toEqual([1, null])
    expect(rules.dropOut(s, 1, 'forfeit').result).toEqual({ winner: 2, reason: 'forfeit' })
  })
  it('keeps every start square safe', () => {
    for (let c = 0; c < 4; c++) expect(STARS).toContain(loopSquare(c, 0))
  })
  it.each([2, 3, 4])('always finishes with %i computers, and timeouts never stall', (n) => {
    let s = rules.newGame([0, 1, 2, 3].map((i) => i < n), 0)
    for (let i = 0; i < 20_000 && !s.result; i++) {
      if (i % 17 === 0) s = rules.timeout(s)
      else {
        const a = chooseMove(rules.view(s, s.turn), 'hard')
        expect(rules.legal(s, s.turn, a)).toBe(true)
        s = rules.apply(s, s.turn, a)
      }
    }
    expect(s.result?.reason).toBe('home')
  })
  it('hard wins more than easy', () => {
    let wins = 0
    const games = 200
    for (let g = 0; g < games; g++) {
      let s = rules.newGame([true, true, false, false], g % 2)
      while (!s.result) s = rules.apply(s, s.turn, chooseMove(rules.view(s, s.turn), s.turn === 0 ? 'hard' : 'easy'))
      wins += Number(s.result.winner === 0)
    }
    expect(wins / games).toBeGreaterThan(0.55)
  })
})
