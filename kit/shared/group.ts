// A group: friends who stay together from game to game. It shares its 6-letter code with the
// game rooms, so /?room=CODE, /whot/?room=CODE and /stitchfour/?room=CODE are the same people.
import type { OnlineGameId } from './games'

export const GROUP_PARTY = 'group' // kebab-case of the Group binding
export const GROUP_MAX = 8

export type Place = OnlineGameId | 'hub'

export interface GroupMember {
  id: number // public; the clientId never leaves the server
  name: string
  at: Place | null // null = not connected
  wins: number // across every game
}

export interface GroupState {
  code: string
  members: GroupMember[]
  game: OnlineGameId | null // what the group is playing
  playing: boolean // a round is running, so no switching
}

export type GroupClientMsg =
  | { t: 'hello'; clientId: string; name: string; at: Place }
  | { t: 'pick'; game: OnlineGameId }
  | { t: 'rename'; name: string }
  | { t: 'leave' }

export type GroupServerMsg =
  | { t: 'state'; group: GroupState; you: number }
  | { t: 'go'; game: OnlineGameId } // someone picked: everyone moves
  | { t: 'error'; code: 'full'; message: string }
