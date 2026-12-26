import { describe, expect, it } from 'vitest'
import { rules } from '../../apps/ludo/shared/game'
import { parseClientMsg } from './messages'

const p = (o: unknown) => parseClientMsg(JSON.stringify(o), rules.parse)

describe('table messages', () => {
  it('accepts valid messages and keeps only known fields', () => {
    expect(p({ t: 'act', a: { t: 'move', p: 2, d: 3, junk: 1 }, ply: 4 })).toEqual({ t: 'act', a: { t: 'move', p: 2, d: 3 }, ply: 4 })
    expect(p({ t: 'hello', clientId: 'abc', name: 'Ann' })).toEqual({ t: 'hello', clientId: 'abc', name: 'Ann' })
    for (const t of ['start', 'rematch', 'leave']) expect(p({ t, x: 1 })).toEqual({ t })
  })
  it('rejects the rest', () => {
    for (const bad of [null, [], {}, { t: 'nope' }, { t: 'act' }, { t: 'act', a: { t: 'move', p: 9, d: 3 }, ply: 0 }, { t: 'act', a: { t: 'roll' }, ply: -1 }, { t: 'act', a: { t: 'roll' } }, { t: 'react', id: 99 }, { t: 'hello', clientId: '', name: 'x' }, { t: 'rename', name: 'x'.repeat(65) }]) expect(p(bad)).toBeNull()
  })
})
