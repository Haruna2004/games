import { describe, expect, it } from 'vitest'
import { makeLevel, newLevel, resume, rules, size, tangled, type Pin } from './game'

describe('untangle', () => {
  it('sees a crossing, a thread over a button, and threads that only share a button', () => {
    const square: Pin[] = [[0.1, 0.1], [0.9, 0.9], [0.9, 0.1], [0.1, 0.9]]
    expect(tangled(square, [[0, 1], [2, 3]])).toEqual([true, true])
    expect(tangled(square, [[0, 2], [3, 1]])).toEqual([false, false])
    expect(tangled(square, [[0, 1], [0, 2]])).toEqual([false, false])
    expect(tangled([[0.1, 0.5], [0.9, 0.5], [0.5, 0.51]], [[0, 1]])).toEqual([true])
  })
  it('sixty levels: always tangled, always tied twice, growing, the same every time', () => {
    for (let level = 1; level <= 60; level++) {
      const { pins, threads } = makeLevel(level)
      expect(pins).toHaveLength(size(level))
      expect(tangled(pins, threads).filter(Boolean).length, `level ${level}`).toBeGreaterThanOrEqual(2)
      for (let k = 0; k < pins.length; k++) expect(threads.filter((t) => t.includes(k)).length, `level ${level}, button ${k}`).toBeGreaterThanOrEqual(1)
      for (const [x, y] of pins) expect(Math.min(x, y, 1 - x, 1 - y)).toBeGreaterThan(0.05)
    }
    expect(makeLevel(9)).toEqual(makeLevel(9))
    expect(size(20)).toBeGreaterThan(size(3))
  })
  it('ends the moment nothing crosses', () => {
    let s = { ...newLevel(1), pins: [[0.1, 0.1], [0.9, 0.9], [0.9, 0.1], [0.1, 0.9]] as Pin[], threads: [[0, 1], [2, 3]] as [number, number][] }
    s = { ...s, ...rules.apply(s, 0, { t: 'move', i: 0, x: 0.2, y: 0.2 }) }
    expect(s.result).toBeNull()
    s = { ...s, ...rules.apply(s, 0, { t: 'move', i: 0, x: 0.93, y: 0.5 }) }
    expect(s.result?.reason).toBe('solved')
  })
  it('keeps the buttons on the cloth, and your place', () => {
    const s = rules.apply(newLevel(7), 0, { t: 'move', i: 0, x: 4, y: -2 })
    expect(s.pins[0]).toEqual([0.95, 0.05])
    expect(resume(JSON.parse(JSON.stringify(s)))).toEqual(s)
    expect(resume({ ...s, pins: s.pins.slice(1) })).toBeNull()
  })
})
