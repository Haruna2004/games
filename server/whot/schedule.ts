// Pure alarm scheduling for a room. One Durable Object alarm serves the turn
// clock, the reconnect forfeit and idle cleanup, so it is the min of all due times.
import type { Seat } from '../../apps/whot/shared/game'
import { RECONNECT_MS, type RoomState } from '../../apps/whot/shared/protocol'

export const ROOM_TTL_MS = 24 * 60 * 60 * 1000 // idle rooms are deleted after this

export interface ClockState {
  status: RoomState['status']
  turnDeadline: number | null
  dealAt: number | null // when the next round starts without the undecided
  goneSince: (number | null)[] // when each seat still in the game disconnected
  lastActive: number
  live: number // open sockets right now
}

export interface Due {
  forfeit: Seat | null // seat that stayed away too long
  timeout: boolean
  deal: boolean
  cleanup: boolean
}

// Cleanup applies in any status, so a lone waiting host is covered too.
export const cleanupAt = (s: ClockState): number | null => (s.live === 0 ? s.lastActive + ROOM_TTL_MS : null)

function forfeitTimes(s: ClockState): [Seat, number][] {
  if (s.status !== 'playing') return []
  return s.goneSince.flatMap((gone, seat): [Seat, number][] => (gone ? [[seat, gone + RECONNECT_MS]] : []))
}

export function dueActions(s: ClockState, now: number): Due {
  const forfeit = forfeitTimes(s).find(([, at]) => now >= at)?.[0] ?? null
  const timeout = s.status === 'playing' && !!s.turnDeadline && now >= s.turnDeadline
  const deal = s.status === 'over' && s.dealAt !== null && now >= s.dealAt
  const c = cleanupAt(s)
  return { forfeit, timeout, deal, cleanup: c !== null && now >= c }
}

export function nextAlarm(s: ClockState): number | null {
  const times = forfeitTimes(s).map(([, at]) => at)
  if (s.status === 'playing' && s.turnDeadline) times.push(s.turnDeadline)
  if (s.status === 'over' && s.dealAt !== null) times.push(s.dealAt)
  const c = cleanupAt(s)
  if (c !== null) times.push(c)
  return times.length ? Math.min(...times) : null
}
