import { describe, expect, it } from 'vitest'
import { MAX_STRING } from '../limits'
import { parseClientMsg } from './messages'

describe('parseClientMsg', () => {
  const p = (o: unknown) => parseClientMsg(JSON.stringify(o))
  it('accepts valid messages', () => {
    expect(p({ t: 'hello', clientId: 'abc', name: 'Ann' })).toEqual({ t: 'hello', clientId: 'abc', name: 'Ann' })
    expect(p({ t: 'play', card: 53, shape: 'star', ply: 0 })).toEqual({ t: 'play', card: 53, shape: 'star', ply: 0 })
    expect(p({ t: 'play', card: 3, ply: 4, x: 1 })).toEqual({ t: 'play', card: 3, ply: 4 })
    expect(p({ t: 'draw', ply: 2 })).toEqual({ t: 'draw', ply: 2 })
    expect(p({ t: 'start' })).toEqual({ t: 'start' })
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
  it('validates play and draw fields', () => {
    for (const bad of [{ card: 54 }, { card: -1 }, { card: 1.5 }, { card: '1' }, { card: 1, shape: 'whot' }, { card: 1, ply: -1 }, { card: 1, ply: null }])
      expect(p({ t: 'play', ply: 0, ...bad })).toBeNull()
    expect(p({ t: 'draw' })).toBeNull()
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
