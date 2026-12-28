import { describe, expect, it } from 'vitest'
import { REACH, WIDE, axisOf, rules, type State } from './game'
import { HOLES, PATTERN_IDS } from './patterns'

const go = (s: State, x: number, y: number) => {
  s = rules.apply(s, 0, { t: 'move', v: Math.round(x) })
  return s.result ? s : rules.apply(s, 1, { t: 'move', v: Math.round(y) })
}
const start = (pattern: (typeof PATTERN_IDS)[number]) => rules.apply(rules.newGame([true, true], 0), 1, { t: 'pick', pattern })

describe('stitch together', () => {
  it('every shape stays on the cloth, with holes far enough apart', () => {
    for (const id of PATTERN_IDS) {
      const h = HOLES[id]
      expect(h.length, id).toBeGreaterThan(12)
      expect(h.length, id).toBeLessThan(50)
      h.forEach(([x, y], i) => {
        expect(Math.min(x, y, 1000 - x, 1000 - y), `${id} ${i}`).toBeGreaterThan(40)
        if (i) expect(Math.hypot(x - h[i - 1][0], y - h[i - 1][1]), `${id} ${i}`).toBeGreaterThan(REACH * 1.8)
      })
    }
  })
  it('two careful hands sew every shape without a slip', () => {
    for (const id of PATTERN_IDS) {
      let s = start(id)
      const h = HOLES[id]
      for (let i = 1; i < h.length; i++) for (let t = 0.1; t < 1.05 && !s.result; t += 0.1) s = go(s, h[i - 1][0] + (h[i][0] - h[i - 1][0]) * t, h[i - 1][1] + (h[i][1] - h[i - 1][1]) * t)
      expect([id, s.slips, s.result?.reason, s.bends.length]).toEqual([id, 0, 'solved', h.length - 1])
    }
  })
  it('a wander is one slip, however long, and bends the stitch', () => {
    let s = start('stairs')
    const [x, y] = s.at
    for (const dx of [WIDE + 10, WIDE + 40, WIDE + 10]) s = rules.apply(s, 0, { t: 'move', v: x + dx })
    expect([s.slips, s.off]).toEqual([1, true])
    s = rules.apply(s, 0, { t: 'move', v: x })
    expect(s.off).toBe(false)
    s = rules.apply(s, 1, { t: 'move', v: y - 90 })
    expect([s.next, s.bends[0]]).toEqual([2, [x + WIDE + 40, y]])
  })
  it('each has one direction, and they swap', () => {
    expect([axisOf({ starter: 0 }, 0), axisOf({ starter: 1 }, 0)]).toEqual([0, 1])
    const s = start('heart')
    expect(rules.apply(s, 0, { t: 'move', v: 9 }).at).toEqual([9, s.at[1]])
    expect(rules.apply(s, 1, { t: 'move', v: 9 }).at).toEqual([s.at[0], 9])
  })
  it('small moves travel alone; holes and slips go to everyone', () => {
    const s = start('stairs')
    const small = { t: 'move', v: s.at[0] + 5 } as const
    expect(rules.quiet!(s, rules.apply(s, 0, small), small)).toBe(true)
    const big = { t: 'move', v: s.at[0] + 200 } as const
    expect(rules.quiet!(s, rules.apply(s, 0, big), big)).toBe(false)
    expect([rules.parse({ t: 'move', v: 1.5 }), rules.parse({ t: 'pick', pattern: 'toString' })]).toEqual([null, null])
  })
})
