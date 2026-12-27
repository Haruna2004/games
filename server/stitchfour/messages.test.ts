import { describe, expect, it } from 'vitest'
import { MAX_STRING } from '../limits'
import { parseClientMsg } from './messages'

describe('parseClientMsg', () => {
  const p = (o: unknown) => parseClientMsg(JSON.stringify(o))
  it('accepts valid messages', () => {
    expect(p({ t: 'hello', clientId: 'abc', name: 'Ann' })).toEqual({ t: 'hello', clientId: 'abc', name: 'Ann' })
    expect(p({ t: 'move', col: 6, ply: 0 })).toEqual({ t: 'move', col: 6, ply: 0 })
    expect(p({ t: 'react', text: ' Hi  there ' })).toEqual({ t: 'react', text: 'Hi there' })
    expect(p({ t: 'report', seat: 1, name: 'Bo', why: 'words', x: 1 })).toEqual({ t: 'report', seat: 1, name: 'Bo', why: 'words' })
    expect(p({ t: 'rename', name: 'Bo' })).toEqual({ t: 'rename', name: 'Bo' })
    expect(p({ t: 'rematch' })).toEqual({ t: 'rematch' })
    expect(p({ t: 'leave' })).toEqual({ t: 'leave' })
  })
  it('rejects garbage', () => {
    for (const raw of ['', 'nope', 'null', '[]', '"x"', '1']) expect(parseClientMsg(raw)).toBeNull()
    expect(p({ t: 'nope' })).toBeNull()
    expect(p({})).toBeNull()
  })
  it('validates move fields', () => {
    expect(p({ t: 'move', col: 7, ply: 0 })).toBeNull()
    expect(p({ t: 'move', col: -1, ply: 0 })).toBeNull()
    expect(p({ t: 'move', col: 1.5, ply: 0 })).toBeNull()
    expect(p({ t: 'move', col: '1', ply: 0 })).toBeNull()
    expect(p({ t: 'move', col: 1, ply: -1 })).toBeNull()
    expect(p({ t: 'move', col: 1, ply: 99 })).toBeNull()
    expect(p({ t: 'move', col: 1 })).toBeNull()
  })
  it('validates quick messages and reports', () => {
    expect(p({ t: 'react', id: 1 })).toBeNull()
    expect(p({ t: 'react', text: '\u200B' })).toBeNull()
    expect(p({ t: 'report', seat: 1, name: 'Bo', why: 'toString' })).toBeNull()
  })
  it('validates strings', () => {
    const long = 'x'.repeat(MAX_STRING + 1)
    expect(p({ t: 'hello', clientId: long, name: 'a' })).toBeNull()
    expect(p({ t: 'hello', clientId: '', name: 'a' })).toBeNull()
    expect(p({ t: 'hello', clientId: 'a', name: long })).toBeNull()
    expect(p({ t: 'hello', clientId: 5, name: 'a' })).toBeNull()
    expect(p({ t: 'rename', name: long })).toBeNull()
    expect(p({ t: 'rename', name: 5 })).toBeNull()
    expect(p({ t: 'hello', clientId: 'x'.repeat(MAX_STRING), name: 'x'.repeat(MAX_STRING) })).not.toBeNull()
  })
})
