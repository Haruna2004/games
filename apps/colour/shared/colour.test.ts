import { describe, expect, it } from 'vitest'
import { SCENES, SCENE_IDS } from '../../../kit/pictures/scenes'
import { N, PATTERNS, count, left, pack, percent, resume, rules, unpack } from './game'

const start = () => rules.apply(rules.newGame([true], 0), 0, { t: 'pick', pic: 'owl', sewn: unpack('') })

describe('colour by stitch', () => {
  it('every picture has a full pattern, in threads it knows', () => {
    for (const id of SCENE_IDS) {
      const { tones, cells } = PATTERNS[id]
      expect(cells).toHaveLength(N * N)
      expect(tones.length).toBeGreaterThan(4)
      expect(tones.every((t) => t in SCENES[id].colours)).toBe(true)
      for (let t = 0; t < tones.length; t++) expect(cells.includes(t)).toBe(true)
    }
  })
  it('sews squares, counts what is left, and finishes', () => {
    let s = start()
    const { cells } = PATTERNS.owl
    const first = cells.flatMap((c, i) => (c === 0 ? [i] : []))
    s = rules.apply(s, 0, { t: 'sew', cells: first.slice(-10) })
    expect([count(s.sewn), left(s)[0]]).toEqual([10, first.length - 10])
    s = rules.apply(s, 0, { t: 'sew', cells: cells.map((_, i) => i).slice(1) })
    expect([s.result, percent(s.sewn)]).toEqual([null, 99])
    expect(rules.apply(s, 0, { t: 'sew', cells: [0] }).result?.reason).toBe('cleared')
  })
  it('packs small and comes back the same', () => {
    const { sewn } = rules.apply(start(), 0, { t: 'sew', cells: [0, 3, 77, 1599] })
    expect(pack(sewn)).toHaveLength(400)
    expect(unpack(pack(sewn))).toBe(sewn)
    expect(count(unpack('rubbish'))).toBe(0)
  })
  it('one put away can be picked up again; a finished one starts over', () => {
    const s = rules.apply(start(), 0, { t: 'sew', cells: [5] })
    const shelved = rules.apply(s, 0, { t: 'shelve' })
    expect(shelved.pic).toBeNull()
    expect(rules.apply(shelved, 0, { t: 'pick', pic: 'owl', sewn: s.sewn }).sewn).toBe(s.sewn)
    expect(count(rules.apply(shelved, 0, { t: 'pick', pic: 'owl', sewn: '1'.repeat(1600) }).sewn)).toBe(0)
    expect(resume(JSON.parse(JSON.stringify(s)))).toEqual(s)
    expect(resume({ ...s, sewn: '01' })).toBeNull()
  })
})
