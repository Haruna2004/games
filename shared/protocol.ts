// Messages between the browser and the online room (party/room.ts).
import type { Seat, Shape, View } from './game'

export const PARTY = 'whot-room' // kebab-case of the WhotRoom binding
export const TURN_MS = 45_000 // then the server goes to market for you
export const MAX_STRIKES = 2 // turns missed in a row before you're out of the game
export const REDEAL_MS = 15_000 // once two players want another game, the rest get this long to join in
export const RECONNECT_MS = 60_000
export const NAME_MAX = 20

// Matchmaking lobby (party/lobby.ts): one global instance.
export const LOBBY_PARTY = 'lobby' // kebab-case of the Lobby binding
export const LOBBY_ROOM = 'main'
export const SEEK_TIMEOUT_MS = 5 * 60_000 // seekers are dropped after this
export const REPAIR_MS = 2 * 60_000 // don't re-pair the same two players within this...
export const REPAIR_WAIT_MS = 15_000 // ...unless both have waited this long

// Room codes avoid look-alike characters (0/O, 1/I/L).
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
export const CODE_LENGTH = 6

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
export type ReactionId = number // index into REACTIONS

export interface SeatInfo {
  name: string
  connected: boolean
}

/** What everyone in the room may know. Cards travel separately, in each player's own View. */
export interface RoomState {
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
  | { t: 'react'; id: ReactionId }
  | { t: 'rename'; name: string }
  | { t: 'rematch' }
  | { t: 'leave' }

export type ServerMsg =
  | { t: 'state'; room: RoomState; view: View | null; you: Seat | null; now: number }
  | { t: 'react'; from: Seat; id: ReactionId }
  | { t: 'error'; code: 'full' | 'bad-msg'; message: string }

export type LobbyClientMsg = { t: 'seek'; clientId: string } | { t: 'cancel' }

export type LobbyServerMsg =
  | { t: 'count'; seeking: number } // players looking right now, you included
  | { t: 'matched'; code: string }
  | { t: 'error'; code: 'timeout' | 'bad-msg' | 'busy'; message: string }

export function randomCode(rand: () => number = Math.random): string {
  let s = ''
  for (let i = 0; i < CODE_LENGTH; i++) s += CODE_ALPHABET[Math.floor(rand() * CODE_ALPHABET.length)]
  return s
}

export function normalizeCode(input: string): string | null {
  const s = input.toUpperCase().replace(/[^A-Z0-9]/g, '')
  if (s.length !== CODE_LENGTH) return null
  for (const ch of s) if (!CODE_ALPHABET.includes(ch)) return null
  return s
}

export const cleanName = (name: string) => name.replace(/\s+/g, ' ').trim().slice(0, NAME_MAX)
