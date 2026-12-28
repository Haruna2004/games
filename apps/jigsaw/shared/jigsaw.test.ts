import { describe, expect, it } from 'vitest'
import { homeOf, isEdge, resume, rules, sewn, trayOrder, type Action, type State } from './game'

const on = (...seats: number[]) => Array.from({ length: 8 }, (_, i) => seats.includes(i))
const run = (s: State, ...moves: [number, Action][]) => moves.reduce((x, [seat, a]) => (rules.legal(x, seat, a) ? rules.apply(x, seat, a) : x), s)
const start = () => run(rules.newGame(on(0, 1), 0, () => 0.3), [0, { t: 'pick', pic: 'cat', n: 4 }])
const place = (p: number, seat = 0): [number, Action][] => [[seat, { t: 'take', p }], [seat, { t: 'drop', p, x: homeOf(p, 4)[0] + 0.02, y: homeOf(p, 4)[1] - 0.03 }]]

describe('jigsaw', () => {
  it('sixteen pieces in the tray, in the same shuffled order for everyone', () => {
    const s = start()
    expect(s.at.every((x) => x === null)).toBe(true)
    expect(trayOrder(16, s.cut)).toEqual(trayOrder(16, s.cut))
    expect([...trayOrder(16, s.cut)].sort((a, b) => a - b)).toEqual(Array.from({ length: 16 }, (_, i) => i))
    expect(trayOrder(100, 5)).not.toEqual(Array.from({ length: 100 }, (_, i) => i))
  })
  it('two hands can hold two pieces, but never the same one', () => {
    const s = run(start(), [0, { t: 'take', p: 3 }], [1, { t: 'take', p: 3 }], [1, { t: 'take', p: 5 }])
    expect([s.held[3], s.held[5]]).toEqual([0, 1])
    expect(rules.legal(s, 1, { t: 'move', p: 3, x: 0, y: 0 })).toBe(false)
  })
  it('near its place it is sewn in and stays; anywhere else it just lies there', () => {
    const s = run(start(), ...place(6), [0, { t: 'take', p: 7 }], [0, { t: 'drop', p: 7, x: 0.1, y: 0.1 }])
    expect([s.by[6], s.at[6]]).toEqual([0, homeOf(6, 4)])
    expect([s.by[7], s.at[7]]).toEqual([null, [0.1, 0.1]])
    expect(rules.legal(s, 1, { t: 'take', p: 6 })).toBe(false)
  })
  it('back to the tray', () => {
    const s = run(start(), [0, { t: 'take', p: 7 }], [0, { t: 'move', p: 7, x: 0.1, y: 0.1 }], [0, { t: 'back', p: 7 }])
    expect([s.at[7], s.held[7]]).toEqual([null, null])
  })
  it('done when every piece is in, and it knows who did what', () => {
    const s = run(start(), ...Array.from({ length: 16 }, (_, p) => place(p, p % 4 ? 0 : 1)).flat())
    expect(s.result).toEqual({ winner: null, reason: 'solved' })
    expect([sewn(s), sewn(s, 0), sewn(s, 1)]).toEqual([16, 12, 4])
  })
  it('someone leaving lets go of their piece, and can come back', () => {
    const s = rules.dropOut(run(start(), [1, { t: 'take', p: 3 }]), 1, 'forfeit')
    expect([s.held[3], s.active[1], s.result]).toEqual([null, false, null])
    expect(rules.join!(s, 1).active[1]).toBe(true)
  })
  it('following along gives the same picture as the room', () => {
    const s = start()
    const a: Action = { t: 'take', p: 2 }
    expect(rules.follow!(rules.view(s, 1), 0, a)).toEqual(rules.view(rules.apply(s, 0, a), 1))
    expect(rules.quiet!(s, rules.apply(s, 0, a), a)).toBe(true)
  })
  it('keeps your place, and refuses nonsense', () => {
    const s = run(start(), ...place(6), [0, { t: 'take', p: 7 }])
    expect(resume(JSON.parse(JSON.stringify(s)))).toEqual({ ...s, held: s.held.map(() => null) })
    expect(resume({ ...s, n: 5 })).toBeNull()
    for (const bad of [null, {}, { t: 'pick', pic: 'x', n: 4 }, { t: 'pick', pic: 'cat', n: 5 }, { t: 'move', p: 1, x: 99, y: 0 }, { t: 'take', p: 100 }]) expect(rules.parse(bad)).toBeNull()
    expect(isEdge(5, 4)).toBe(false)
    expect(isEdge(7, 4)).toBe(true)
  })
})
