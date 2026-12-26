import { describe, expect, it } from 'vitest'
import { chooseMove } from '../src/bot/choose'
import { BASE, HOME, STARS, loopSquare, movable, rules, usable, type State } from './game'

const die = (...n: number[]) => () => (n.shift()! - 0.5) / 6
const two = (over: Partial<State> = {}): State => ({ ...rules.newGame([true, true, false, false], 0), ...over })
const set = (...rows: number[][]) => [...rows, ...Array(4 - rows.length).fill([BASE, BASE, BASE, BASE])]

describe('ludo', () => {
  it('seats two players opposite each other', () => {
    expect(two().corner).toEqual([0, 2, 1, 3])
    expect(rules.newGame([false, true, false, true], 1).corner).toEqual([1, 0, 3, 2])
    expect(rules.newGame([true, true, true, false], 0).corner.slice(0, 3)).toEqual([0, 1, 2])
  })
  it('needs a six to come out, and each die moves a piece', () => {
    expect(rules.apply(two(), 0, { t: 'roll' }, die(4, 5)).turn).toBe(1)
    let s = rules.apply(two(), 0, { t: 'roll' }, die(3, 6))
    expect([s.dice, usable(s, 0), s.turn]).toEqual([[3, 6], [6], 0]) // the 3 has to wait
    expect(rules.legal(s, 0, { t: 'move', p: 0, d: 3 })).toBe(false)
    s = rules.apply(s, 0, { t: 'move', p: 2, d: 6 })
    expect([s.pieces[0], s.dice, s.turn]).toEqual([[BASE, BASE, 0, BASE], [3], 0])
    expect(rules.legal(s, 0, { t: 'roll' })).toBe(false)
    expect(rules.legal(s, 0, { t: 'move', p: 2, d: 6 })).toBe(false) // that one is used
    s = rules.apply(s, 0, { t: 'move', p: 2, d: 3 })
    expect([s.pieces[0][2], s.dice, s.turn]).toEqual([3, [], 1])
  })
  it('a double six brings out two and rolls again', () => {
    let s = rules.apply(two(), 0, { t: 'roll' }, die(6, 6))
    s = rules.apply(s, 0, { t: 'move', p: 0, d: 6 })
    s = rules.apply(s, 0, { t: 'move', p: 1, d: 6 })
    expect([s.pieces[0], s.turn, s.dice, s.again]).toEqual([[0, 0, BASE, BASE], 0, [], false])
    expect(rules.apply(s, 0, { t: 'roll' }, die(1, 2)).turn).toBe(0)
  })
  it('skips a die nothing can use', () => {
    const s = rules.apply(two({ pieces: set([50, HOME, HOME, HOME]), dice: [5, 4] }), 0, { t: 'move', p: 0, d: 5 })
    expect([s.turn, s.dice, s.events.at(-1)]).toEqual([1, [], { k: 'stuck', seat: 0, dice: [4] }])
  })
  it('captures and sends home, but not on a star', () => {
    // seat 1 sits in corner 2, 26 squares round: its 2 is loop square 28
    const s = rules.apply(two({ pieces: set([25, -1, -1, -1], [2, -1, -1, -1]), dice: [3] }), 0, { t: 'move', p: 0, d: 3 })
    expect([s.pieces[1][0], s.turn]).toEqual([BASE, 1])
    const safe = rules.apply(two({ pieces: set([23, -1, -1, -1], [0, -1, -1, -1]), dice: [3] }), 0, { t: 'move', p: 0, d: 3 })
    expect(safe.pieces[1][0]).toBe(0)
  })
  it('wants the exact number to finish, and four home wins', () => {
    const last = { pieces: set([54, HOME, HOME, HOME]) }
    expect(movable(last, 0, 3)).toEqual([])
    expect(rules.apply(two({ ...last, dice: [2, 5] }), 0, { t: 'move', p: 0, d: 2 }).result).toEqual({ winner: 0, reason: 'home' })
  })
  it('plays the whole turn for someone too slow, as one step', () => {
    const s = rules.timeout(two({ pieces: set([10, BASE, BASE, BASE]) }), die(2, 3))
    expect([s.pieces[0][0], s.turn, s.ply]).toEqual([15, 1, 1])
    expect(s.events.map((e) => e.k)).toEqual(['roll', 'move', 'move'])
  })
  it('rejects nonsense', () => {
    for (const bad of [null, {}, { t: 'move', p: 0 }, { t: 'move', p: 0, d: 7 }, { t: 'move', p: 4, d: 1 }]) expect(rules.parse(bad)).toBeNull()
  })
  it('opens games saved with one die', () => {
    const { dice: _, again: __, ...rest } = two()
    const old = { ...rest, die: 4, shown: 4, sixes: 0, pieces: set([3, -1, -1, -1]) } as unknown as State
    const s = rules.revive!(old)
    expect([s.dice, s.shown]).toEqual([[4], [4, 6]])
    expect(rules.apply(s, 0, { t: 'move', p: 0, d: 4 }).turn).toBe(1)
    expect(rules.revive!(s)).toBe(s)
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
