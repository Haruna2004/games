import { describe, expect, it } from 'vitest'
import { parseHandoff } from './handoff'

const profile = JSON.stringify({ name: 'Ada', clientId: 'a' })

describe('parseHandoff', () => {
  it('takes what a browser keeps for us', () => {
    const all = { 'games:profile': profile, 'whot:settings': '{}' }
    expect(parseHandoff(all)).toEqual(all)
  })
  it('refuses anything else', () => {
    for (const bad of [null, [], {}, { 'whot:settings': '{}' }, { 'games:profile': '{}' }, { 'games:profile': 'x' }, { 'games:profile': profile, other: '1' }, { 'games:profile': profile, 'whot:settings': 1 }, { 'games:profile': profile, 'whot:settings': 'x'.repeat(8001) }])
      expect(parseHandoff(bad)).toBeNull()
  })
})
