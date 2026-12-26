import { describe, expect, it } from 'vitest'
import { RECONNECT_MS } from '../../apps/whot/shared/protocol'
import { ROOM_TTL_MS, cleanupAt, dueActions, nextAlarm, type ClockState } from './schedule'

const T = 1_000_000
const base = (over: Partial<ClockState> = {}): ClockState => ({
  status: 'playing',
  turnDeadline: T + 120_000,
  dealAt: null,
  goneSince: [null, null],
  lastActive: T,
  live: 2,
  ...over,
})

describe('dueActions', () => {
  it('nothing due early', () => {
    expect(dueActions(base(), T + 1)).toEqual({ forfeit: null, timeout: false, deal: false, cleanup: false })
  })
  it('turn timeout due at the deadline', () => {
    expect(dueActions(base(), T + 120_000).timeout).toBe(true)
  })
  it('forfeit due after the reconnect window', () => {
    const s = base({ goneSince: [null, T] })
    expect(dueActions(s, T + RECONNECT_MS - 1).forfeit).toBeNull()
    expect(dueActions(s, T + RECONNECT_MS).forfeit).toBe(1)
  })
  it('no turn or forfeit actions outside playing', () => {
    const s = base({ status: 'over', turnDeadline: null, goneSince: [T, null] })
    expect(dueActions(s, T + 10 * RECONNECT_MS)).toMatchObject({ forfeit: null, timeout: false })
  })
  it('next deal due only once the game is over', () => {
    const s = base({ status: 'over', turnDeadline: null, dealAt: T + 5 })
    expect(nextAlarm(s)).toBe(T + 5)
    expect(dueActions(s, T + 4).deal).toBe(false)
    expect(dueActions(s, T + 5).deal).toBe(true)
    expect(dueActions({ ...s, status: 'playing' }, T + 5).deal).toBe(false)
  })
  it('cleanup due only when idle for the TTL', () => {
    const idle = base({ live: 0, status: 'waiting', turnDeadline: null })
    expect(dueActions(idle, T + ROOM_TTL_MS - 1).cleanup).toBe(false)
    expect(dueActions(idle, T + ROOM_TTL_MS).cleanup).toBe(true)
    expect(dueActions({ ...idle, live: 1 }, T + ROOM_TTL_MS * 2).cleanup).toBe(false)
  })
})

describe('nextAlarm', () => {
  it('is null for an occupied waiting room', () => {
    expect(nextAlarm(base({ status: 'waiting', turnDeadline: null }))).toBeNull()
  })
  it('turn deadline while playing', () => {
    expect(nextAlarm(base())).toBe(T + 120_000)
  })
  it('picks the earliest of turn deadline and forfeit', () => {
    const s = base({ goneSince: [T, null] })
    expect(nextAlarm(s)).toBe(T + RECONNECT_MS)
    expect(nextAlarm({ ...s, turnDeadline: T + 10_000 })).toBe(T + 10_000)
  })
  it('cleanup when idle, even after the game is over', () => {
    const s = base({ status: 'over', turnDeadline: null, live: 0, lastActive: T })
    expect(cleanupAt(s)).toBe(T + ROOM_TTL_MS)
    expect(nextAlarm(s)).toBe(T + ROOM_TTL_MS)
  })
  it('game timers beat cleanup when both are scheduled', () => {
    const s = base({ live: 0, goneSince: [T, T] })
    expect(nextAlarm(s)).toBe(T + RECONNECT_MS)
  })
  it('ignores the forfeit clock when not playing', () => {
    expect(nextAlarm(base({ status: 'waiting', turnDeadline: null, goneSince: [T, null] }))).toBeNull()
  })
})
