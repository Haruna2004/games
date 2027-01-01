// Messages between the browser and the online room (server/whot/room.ts).
export * from '../../../kit/shared/rooms'
import type { ReportReason } from '../../../kit/shared/chat'
import type { HoldMsg, HoldState } from '../../../kit/shared/hold'
import type { WatchState } from '../../../kit/shared/watch'
import type { Seat, Shape, View } from './game'

export const PARTY = 'whot-room' // kebab-case of the WhotRoom binding
export const TURN_MS = 45_000 // then the server goes to market for you
export const MAX_STRIKES = 3 // turns missed in a row before you're out of the game
export const REDEAL_MS = 15_000 // once two players want another game, the rest get this long to join in

export const REACTIONS = [
  'Hurry up',
  'Go to market!',
  'Check up',
  'Good game',
  'Wahala!',
  '❤️',
  '😂',
  '😮',
  '🔥',
  '🙄',
] as const

export interface SeatInfo {
  name: string
  connected: boolean
}

/** What everyone in the room may know. Cards travel separately, in each player's own View. */
export interface RoomState extends HoldState, WatchState {
  code: string
  seats: (SeatInfo | null)[] // MAX_SEATS long
  cap: number // seats in use: 2 for matched rooms
  host: Seat | null // deals the first game: the first connected seat
  status: 'waiting' | 'playing' | 'over'
  turnDeadline: number | null // epoch ms when the current turn times out
  ready: boolean[] // wants another game (while over)
  round: number
  anonymous: boolean // matched game: server-assigned names, no renames
  wins: number[] // friend rooms: games won per seat; resets when a seat changes hands
}

export type ClientMsg =
  | { t: 'hello'; clientId: string; name: string }
  | { t: 'start' } // host deals the first game
  | { t: 'play'; card: number; shape?: Shape; ply: number } // ply = what the client saw, guards double taps
  | { t: 'draw'; ply: number }
  | { t: 'react'; text: string }
  | { t: 'report'; seat: number; name: string; why: ReportReason }
  | { t: 'rename'; name: string }
  | { t: 'rematch' }
  | { t: 'leave' }
  | HoldMsg

export type ServerMsg =
  | { t: 'state'; room: RoomState; view: View | null; you: Seat | null; watch?: number; now: number }
  | { t: 'react'; from: number; text: string } // a seat, or a watcher's number
  | { t: 'error'; code: 'full' | 'bad-msg'; message: string }
