import { describe, expect, it } from 'vitest'
import {
  ABUSE_MAX_MSGS,
  MAX_MSG_BYTES,
  MAX_STRING,
  byteSize,
  check,
  createLimiter,
  parseLobbyMsg,
} from './limits'

describe('rate limiter', () => {
  it('allows a burst of 10 then drops', () => {
    const l = createLimiter(0)
    for (let i = 0; i < 10; i++) expect(check(l, 'play', 0)).toBe('ok')
    expect(check(l, 'play', 0)).toBe('drop')
  })
  it('refills about 4 per second', () => {
    const l = createLimiter(0)
    for (let i = 0; i < 10; i++) check(l, 'play', 0)
    expect(check(l, 'play', 100)).toBe('drop')
    expect(check(l, 'play', 300)).toBe('ok') // 1.2 tokens by now
    expect(check(l, 'play', 300)).toBe('drop')
  })
  it('never refills past the burst', () => {
    const l = createLimiter(0)
    check(l, 'play', 0)
    for (let i = 0; i < 10; i++) expect(check(l, 'play', 60_000 + i)).toBe('ok')
    expect(check(l, 'play', 60_011)).toBe('drop')
  })
  it('react once per 1.2s', () => {
    const l = createLimiter(0)
    expect(check(l, 'react', 0)).toBe('ok')
    expect(check(l, 'react', 1199)).toBe('drop')
    expect(check(l, 'react', 1200)).toBe('ok')
  })
  it('rename once per 2s, independent of react', () => {
    const l = createLimiter(0)
    expect(check(l, 'rename', 0)).toBe('ok')
    expect(check(l, 'react', 10)).toBe('ok')
    expect(check(l, 'rename', 1999)).toBe('drop')
    expect(check(l, 'rename', 2000)).toBe('ok')
  })
  it('cooldown drops do not burn tokens', () => {
    const l = createLimiter(0)
    check(l, 'react', 0)
    for (let i = 0; i < 5; i++) check(l, 'react', 10)
    expect(l.tokens).toBeCloseTo(9, 1)
  })
  it('flags sustained abuse (> 60 in 10s) and recovers next window', () => {
    const l = createLimiter(0)
    let last = 'ok'
    for (let i = 0; i < ABUSE_MAX_MSGS; i++) last = check(l, 'play', i * 100)
    expect(last).not.toBe('abuse')
    expect(check(l, 'play', 6_500)).toBe('abuse')
    expect(check(l, 'play', 10_001)).not.toBe('abuse')
  })
  it('normal play stays under the abuse limit', () => {
    const l = createLimiter(0)
    for (let i = 0; i < 40; i++) expect(check(l, 'play', i * 250)).toBe('ok') // 4/s
  })
})

describe('byteSize', () => {
  it('counts utf-8 bytes', () => {
    expect(byteSize('abc')).toBe(3)
    expect(byteSize('é')).toBe(2)
    expect(byteSize(new ArrayBuffer(5))).toBe(5)
    expect(byteSize('x'.repeat(5000))).toBeGreaterThan(MAX_MSG_BYTES)
  })
})

describe('parseLobbyMsg', () => {
  it('accepts seek and cancel only', () => {
    expect(parseLobbyMsg('{"t":"seek","clientId":"abc"}')).toEqual({ t: 'seek', clientId: 'abc' })
    expect(parseLobbyMsg('{"t":"cancel","x":1}')).toEqual({ t: 'cancel' })
    expect(parseLobbyMsg('{"t":"seek"}')).toBeNull()
    expect(parseLobbyMsg('{"t":"seek","clientId":""}')).toBeNull()
    expect(parseLobbyMsg(JSON.stringify({ t: 'seek', clientId: 'x'.repeat(MAX_STRING + 1) }))).toBeNull()
    expect(parseLobbyMsg('{"t":"hello","clientId":"a","name":"b"}')).toBeNull()
    expect(parseLobbyMsg('nope')).toBeNull()
    expect(parseLobbyMsg('[]')).toBeNull()
  })
})
