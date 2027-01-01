// What every seat-based table game shares: the shape of its rules, and the messages its rooms speak.
// A game is a set of pure functions; the screen (kit/table) and the room (server/table) do the rest.
import type { ReportReason } from './chat'
import type { REASONS } from './events'
import type { HoldMsg, HoldState } from './hold'
import type { WatchState } from './watch'

export type Seat = number // 0-based

export interface Result {
  winner: Seat | null // null = draw
  reason: (typeof REASONS)[number]
}

/** What every game's state has. The rest is the game's own. */
export interface TableState {
  active: boolean[] // seats dealt into this game and still in it
  starter: Seat
  turn: Seat
  ply: number // goes up with every action: guards double taps
  result: Result | null
}

/** What one seat may know. */
export type TableView = TableState & { seat: Seat | null }

export type Rand = () => number // [0, 1)

export interface Rules<S extends TableState, A, V extends TableView> {
  seats: number
  turnMs: number
  strikes: number // turns missed in a row before you're out
  newGame(active: boolean[], starter: Seat, rand?: Rand): S
  /** Strictly validates an action from the wire. */
  parse(o: unknown): A | null
  legal(s: S, seat: Seat, a: A): boolean
  apply(s: S, seat: Seat, a: A, rand?: Rand): S
  /** Too slow: what happens instead of a move. */
  timeout(s: S, rand?: Rand): S
  dropOut(s: S, seat: Seat, why: 'forfeit' | 'timeout'): S
  view(s: S, seat: Seat | null): V

  /** Fewest people a round can start with. Two, if left out. */
  min?: number
  /** No turns: anyone in the game may act at any time. */
  live?: true
  /** Live games: how long this part of the game lasts. A new key starts the clock again. */
  clock?(s: S): { key: string; ms: number } | null
  /** Plays on when a friend drops, instead of waiting for them. */
  carryOn?: true
  /** No breaks: there is nothing to stop. */
  noPause?: true
  /** Someone sits down in the middle of a game. Leave out and they wait for the next one. */
  join?(s: S, seat: Seat): S
  /** Live games: true for the small, frequent actions, which travel by themselves instead of as a whole new view. */
  quiet?(before: S, after: S, a: A): boolean
  /** The same small action, done to what a player sees. */
  follow?(v: V, seat: Seat, a: A): V
}

export const REDEAL_MS = 15_000 // once two players want another game, the rest get this long to join in

export const seatsOf = (active: boolean[]): Seat[] => active.flatMap((on, s) => (on ? [s] : []))

/** The next seat still playing, clockwise. */
export function nextSeat(active: boolean[], from: Seat): Seat {
  for (let i = 1; i <= active.length; i++) {
    const s = (from + i) % active.length
    if (active[s]) return s
  }
  return from
}

/** Kebab-case of each room's binding. */
export const TABLE_PARTIES = { ludo: 'ludo-room', chess: 'chess-room', scribble: 'scribble-room', checkers: 'checkers-room', snakes: 'snakes-room', tictactoe: 'tictactoe-room', dots: 'dots-room', ayo: 'ayo-room', knowme: 'knowme-room', memory: 'memory-room', needle: 'needle-room', chalk: 'chalk-room', jigsaw: 'jigsaw-room' } as const
export type TableGameId = keyof typeof TABLE_PARTIES

// --- messages between the browser and server/table/room.ts ---

export interface SeatInfo {
  name: string
  connected: boolean
}

/** What everyone in the room may know. The game itself travels as each player's own view. */
export interface RoomState extends HoldState, WatchState {
  code: string
  seats: (SeatInfo | null)[]
  cap: number // seats in use: 2 for matched rooms
  host: Seat | null // starts the first game: the first connected seat
  status: 'waiting' | 'playing' | 'over'
  turnDeadline: number | null // epoch ms when the current turn times out
  ready: boolean[] // wants another game (while over)
  round: number
  anonymous: boolean // matched game: server-assigned names, no renames
  wins: number[] // friend rooms: games won per seat; resets when a seat changes hands
}

export type ClientMsg<A> =
  | { t: 'hello'; clientId: string; name: string }
  | { t: 'start' } // host starts the first game
  | { t: 'act'; a: A; ply: number } // ply = what the client saw; in live games, a number that goes up with each action
  | { t: 'react'; text: string }
  | { t: 'report'; seat: number; name: string; why: ReportReason }
  | { t: 'rename'; name: string }
  | { t: 'rematch' }
  | { t: 'leave' }
  | HoldMsg

export type ServerMsg<V, A = unknown> =
  | { t: 'state'; room: RoomState; view: V | null; you: Seat | null; watch?: number; now: number; seen?: number } // seen: your last action it includes (live games)
  | { t: 'did'; seat: Seat; a: A }
  | { t: 'react'; from: number; text: string } // a seat, or a watcher's number
  | { t: 'error'; code: 'full' | 'bad-msg'; message: string }

export const REACTIONS = ['Hurry up', 'Nice one', 'Oops', 'Good game', 'Wahala!', '❤️', '😂', '😮', '🔥', '🙄'] as const
