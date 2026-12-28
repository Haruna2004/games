import { describe, expect, it } from 'vitest'
import { ASK_MS, AWAY_MS, COUNT_MS } from '../kit/shared/hold'
import { endsEvenly, holdAlarm, mayAct, parseHold, said, settle, tooSlow, type Clocked, type Players } from './hold'

const T = 1_000_000
const room = (over: Partial<Clocked> = {}): Clocked => ({ hold: null, ask: null, turnDeadline: T + 60_000, ...over })
const table = (gone: Record<number, number> = {}, over: Partial<Players> = {}): Players => ({ playing: true, friends: true, active: [0, 1], gone: (s) => gone[s] ?? null, ...over })

describe('someone is away', () => {
  it('stops the clock, and gives the time back when they return', () => {
    const d = room()
    settle(d, table({ 1: T }), T)
    expect(d).toEqual({ hold: { why: 'away', seat: 1, at: T, left: 60_000 }, ask: null, turnDeadline: null })
    expect(mayAct(d, 0, 0)).toBe(false)
    settle(d, table({ 1: T }), T + 5000)
    expect(d.hold!.left).toBe(60_000)
    settle(d, table(), T + 9000)
    expect(d).toEqual({ hold: null, ask: null, turnDeadline: T + 69_000 })
  })
  it('leaves at least ten seconds', () => {
    const d = room({ turnDeadline: T + 1000 })
    settle(d, table({ 0: T }), T)
    settle(d, table(), T)
    expect(d.turnDeadline).toBe(T + 10_000)
  })
  it('moves on to the next one who is away', () => {
    const d = room()
    settle(d, table({ 1: T, 0: T + 10 }), T + 10)
    expect(d.hold!.seat).toBe(1)
    settle(d, table({ 0: T + 10 }), T + 20)
    expect(d.hold).toMatchObject({ why: 'away', seat: 0, at: T + 10 })
  })
  it('asks only after a moment, and offers to play on only with three or more', () => {
    const d = room()
    const p = table({ 1: T })
    settle(d, p, T)
    expect(said(d, p, 0, 'end', T + 100)).toBeNull()
    expect(said(d, p, 0, 'end', T + AWAY_MS)).toBe('end')
    expect(said(d, p, 1, 'end', T + AWAY_MS)).toBeNull()
    expect(said(d, p, 0, 'skip', T + AWAY_MS)).toBeNull()
    expect(said(d, table({ 1: T }, { active: [0, 1, 2] }), 0, 'skip', T + AWAY_MS)).toBe('skip')
  })
  it('strangers and games that carry on are never held', () => {
    for (const over of [{ friends: false }, { carryOn: true }]) {
      const d = room()
      settle(d, table({ 1: T }, over), T)
      expect(d).toEqual(room())
    }
  })
  it('leaving someone who is away is no loss', () => {
    const d = room()
    const p = table({ 1: T })
    expect(endsEvenly(d, p, 0)).toBe(false)
    settle(d, p, T)
    expect(endsEvenly(d, p, 0)).toBe(true)
    expect(endsEvenly(d, p, 1)).toBe(false)
  })
})

describe('out of time', () => {
  it('the late one can still move', () => {
    const d = room()
    tooSlow(d, 0, 90_000, T)
    settle(d, table(), T)
    expect(mayAct(d, 1, 0)).toBe(false)
    expect(mayAct(d, 0, 0)).toBe(true)
    expect(d.hold).toBeNull()
  })
  it('waiting gives them a full turn', () => {
    const d = room()
    tooSlow(d, 0, 90_000, T)
    expect(said(d, table(), 0, 'wait', T)).toBeNull()
    expect(said(d, table(), 1, 'wait', T + 5)).toBe('wait')
    expect(d).toMatchObject({ hold: null, turnDeadline: T + 90_005 })
  })
  it('turns into away if they drop', () => {
    const d = room()
    tooSlow(d, 0, 90_000, T)
    settle(d, table({ 0: T + 1 }), T + 1)
    expect(d.hold).toMatchObject({ why: 'away', seat: 0, left: 90_000 })
  })
})

describe('a break', () => {
  it('one asks, the other agrees, anyone resumes after 3, 2, 1', () => {
    const d = room()
    const p = table()
    said(d, p, 0, 'ask', T)
    settle(d, p, T)
    expect(d.ask).toEqual({ from: 0, at: T, no: [] })
    said(d, p, 0, 'yes', T) // not your own
    expect(d.hold).toBeNull()
    said(d, p, 1, 'yes', T)
    settle(d, p, T)
    expect(d).toEqual({ hold: { why: 'pause', seat: 0, at: T, left: 60_000 }, ask: null, turnDeadline: null })
    expect(holdAlarm(d)).toBeNull()
    settle(d, table({ 0: T, 1: T }), T + 1e6) // everyone may close the app
    expect(d.hold!.why).toBe('pause')
    said(d, p, 1, 'resume', T + 2e6)
    expect(holdAlarm(d)).toBe(T + 2e6 + COUNT_MS)
    settle(d, p, T + 2e6 + COUNT_MS)
    expect(d).toEqual({ hold: null, ask: null, turnDeadline: T + 2e6 + COUNT_MS + 60_000 })
  })
  it('resuming while the other is still out waits for them', () => {
    const d = room({ hold: { why: 'pause', seat: 0, at: T, left: 5 }, turnDeadline: null })
    const p = table({ 0: T })
    said(d, p, 1, 'resume', T + 9)
    settle(d, p, T + 9)
    expect(d.hold).toMatchObject({ why: 'away', seat: 0 })
  })
  it('ends when everyone else says not now, or nobody answers', () => {
    const d = room()
    const p = table({}, { active: [0, 1, 2] })
    said(d, p, 0, 'ask', T)
    said(d, p, 1, 'no', T)
    expect(d.ask).not.toBeNull()
    said(d, p, 2, 'no', T)
    expect(d.ask).toBeNull()
    said(d, p, 0, 'ask', T)
    expect(holdAlarm(d)).toBe(T + ASK_MS)
    settle(d, p, T + ASK_MS)
    expect(d.ask).toBeNull()
  })
  it('not between strangers', () => {
    const d = room()
    said(d, table({}, { friends: false }), 0, 'ask', T)
    expect(d.ask).toBeNull()
  })
})

it('clears when the game is over, and refuses nonsense', () => {
  const d = room({ hold: { why: 'pause', seat: 0, at: T, left: 5 }, turnDeadline: null })
  settle(d, table({}, { playing: false }), T)
  expect(d.hold).toBeNull()
  expect(parseHold({ say: 'ask', x: 1 })).toEqual({ t: 'hold', say: 'ask' })
  expect(parseHold({ say: 'win' })).toBeNull()
})
