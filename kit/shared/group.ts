// A group: friends who stay together from game to game. It shares its 6-letter code with the
// game rooms, so /?room=CODE, /whot/?room=CODE and /stitchfour/?room=CODE are the same people.
import type { OnlineGameId } from './games'

export const GROUP_PARTY = 'group' // kebab-case of the Group binding
export const GROUP_MAX = 30 // here at once
export const MEMBERS_MAX = 40 // remembered, here or not
export const TITLE_MAX = 24
export const GROUPS_MAX = 12 // kept in one person's list

export const cleanTitle = (title: string) => title.replace(/\s+/g, ' ').trim().slice(0, TITLE_MAX)

export type Place = OnlineGameId | 'hub'

export interface GroupMember {
  id: number // public; the clientId never leaves the server
  name: string
  at: Place | null // null = not connected
  wins: number // across every game
}

export interface GroupState {
  code: string
  title: string // '' until someone names it
  owner: number // the member who can remove others
  members: GroupMember[]
  game: OnlineGameId | null // what the group is playing
  playing: boolean // a round is running, so no switching
}

export type GroupClientMsg =
  | { t: 'hello'; clientId: string; name: string; at: Place }
  | { t: 'pick'; game: OnlineGameId }
  | { t: 'rename'; name: string }
  | { t: 'title'; title: string }
  | { t: 'remove'; id: number } // also changes the code, so old links stop working
  | { t: 'leave' } // for good: your place and wins go

export type GroupServerMsg =
  | { t: 'state'; group: GroupState; you: number }
  | { t: 'go'; game: OnlineGameId } // someone picked: everyone moves
  | { t: 'moved'; code: string } // same friends, new code
  | { t: 'error'; code: 'full' | 'gone'; message: string }

/** POST /api/groups: one of your groups, as your list shows it. */
export type GroupPeek =
  | { was: string; gone: true } // forgotten, or you're not in it
  | { was: string; code: string; title: string; others: string[]; here: number; game: OnlineGameId | null }
