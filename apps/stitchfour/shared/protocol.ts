// Messages between the browser and the online room (server/stitchfour/room.ts).
export * from '../../../kit/shared/rooms'
import type { Player } from './game'

export const PARTY = 'stitch-room' // kebab-case of the StitchRoom binding
export const TURN_MS = 120_000

export const REACTIONS = [
  'Hurry up',
  'Nice trick',
  'Cool',
  'Good game',
  'Oops',
  '❤️',
  '😂',
  '😮',
  '🔥',
  '🙄',
] as const
export type ReactionId = number // index into REACTIONS

export type EndReason = 'four' | 'draw' | 'timeout' | 'forfeit'

export interface Seat {
  name: string
  connected: boolean
}

export interface RoomState {
  code: string
  seats: { 1: Seat | null; 2: Seat | null }
  moves: number[]
  starter: Player
  status: 'waiting' | 'playing' | 'over'
  result: { winner: Player | 0; reason: EndReason } | null
  turnDeadline: number | null // epoch ms when the current turn times out
  rematch: { 1: boolean; 2: boolean }
  round: number
  anonymous: boolean // matched game: server-assigned names, no renames
  score: Score // friend rooms: wins per seat this room; resets when a seat changes hands
}

export interface Score {
  1: number
  2: number
  draws: number
}

export const emptyScore = (): Score => ({ 1: 0, 2: 0, draws: 0 })

export function addResult(score: Score, winner: Player | 0): Score {
  return winner === 0 ? { ...score, draws: score.draws + 1 } : { ...score, [winner]: score[winner] + 1 }
}

export type ClientMsg =
  | { t: 'hello'; clientId: string; name: string }
  | { t: 'move'; col: number; ply: number } // ply = moves.length the client saw, guards double taps
  | { t: 'react'; id: ReactionId }
  | { t: 'rename'; name: string }
  | { t: 'rematch' }
  | { t: 'leave' }

export type ServerMsg =
  | { t: 'state'; room: RoomState; you: Player | null; now: number }
  | { t: 'react'; from: Player; id: ReactionId }
  | { t: 'error'; code: 'full' | 'bad-move' | 'bad-msg'; message: string }
