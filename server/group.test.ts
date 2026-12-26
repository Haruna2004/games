import { describe, expect, it } from 'vitest'
import { GROUP_MAX, type Place } from '../kit/shared/group'
import { SETTLE_MS, arrive, freshGroup, isPlaying, join, parseGroupMsg, pick, publicGroup, report } from './groupRules'

const T = 1_000_000
const at = (...p: Place[]) => new Map(p.map((x, i) => [i + 1, x]))
const group = (n: number) => {
  const d = freshGroup(T)
  for (let i = 1; i <= n; i++) join(d, `c${i}`, `P${i}`, at())
  return d
}

describe('members', () => {
  it('keeps your place and wins when you come back', () => {
    const d = group(2)
    report(d, 'whot', false, 'c1')
    expect(join(d, 'c1', 'Ada', at())).toMatchObject({ id: 1, name: 'Ada', wins: 1 })
    expect(d.members).toHaveLength(2)
  })
  it('when full, an absent member makes room; a connected one never does', () => {
    const d = group(GROUP_MAX)
    const all = new Map(d.members.map((m) => [m.id, 'hub' as Place]))
    expect(join(d, 'new', 'New', all)).toBeNull()
    all.delete(3)
    expect(join(d, 'new', 'New', all)).not.toBeNull()
    expect(d.members.some((m) => m.id === 3)).toBe(false)
    expect(d.members).toHaveLength(GROUP_MAX)
  })
  it('never shows client ids', () => {
    expect(JSON.stringify(publicGroup('ABCDEF', group(2), at('hub')))).not.toContain('c1')
  })
})

describe('switching games', () => {
  it('the first game opened becomes the group game', () => {
    const d = group(1)
    arrive(d, 'whot', at(), T)
    expect(d.game).toBe('whot')
  })
  it('a stale link does not pull friends out of their game', () => {
    const d = group(2)
    pick(d, 'stitchfour', at('hub', 'hub'), T)
    arrive(d, 'whot', at('stitchfour'), T + SETTLE_MS * 2)
    expect(d.game).toBe('stitchfour')
  })
  it('a fresh pick holds while pages load, then an empty game can be replaced', () => {
    const d = group(2)
    pick(d, 'stitchfour', at('hub', 'hub'), T)
    arrive(d, 'whot', at('hub'), T + 1000)
    expect(d.game).toBe('stitchfour')
    arrive(d, 'whot', at('hub'), T + SETTLE_MS)
    expect(d.game).toBe('whot')
  })
  it('no switching mid-round, unless everyone has left it', () => {
    const d = group(2)
    pick(d, 'whot', at('hub', 'hub'), T)
    report(d, 'whot', true, null)
    expect(isPlaying(d, at('whot', 'whot'))).toBe(true)
    expect(pick(d, 'stitchfour', at('whot', 'whot'), T)).toBe(false)
    expect(pick(d, 'stitchfour', at('hub', 'hub'), T)).toBe(true)
    expect(d.playing).toBe(false)
  })
  it('too many people for the game', () => {
    const d = group(3)
    expect(pick(d, 'stitchfour', at('hub', 'hub', 'hub'), T)).toBe(false)
    expect(pick(d, 'whot', at('hub', 'hub', 'hub'), T)).toBe(true)
  })
  it('wins add up across games; late news from the last game does not mark the new one busy', () => {
    const d = group(2)
    pick(d, 'whot', at('hub', 'hub'), T)
    report(d, 'whot', false, 'c2')
    pick(d, 'stitchfour', at('whot', 'whot'), T)
    report(d, 'whot', true, null)
    expect(d.playing).toBe(false)
    report(d, 'stitchfour', false, 'c2')
    expect(d.members[1].wins).toBe(2)
  })
})

describe('parseGroupMsg', () => {
  const p = (o: unknown) => parseGroupMsg(JSON.stringify(o))
  it('accepts valid messages only', () => {
    expect(p({ t: 'hello', clientId: 'a', name: 'b', at: 'hub', x: 1 })).toEqual({ t: 'hello', clientId: 'a', name: 'b', at: 'hub' })
    expect(p({ t: 'pick', game: 'whot' })).toEqual({ t: 'pick', game: 'whot' })
    for (const bad of [{ t: 'pick', game: 'fabricman' }, { t: 'pick', game: 'toString' }, { t: 'hello', clientId: 'a', name: 'b', at: 'x' }, { t: 'hello', clientId: '', name: 'b', at: 'hub' }, {}, []])
      expect(p(bad)).toBeNull()
  })
})
