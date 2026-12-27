// Pure group logic: who's in, what they're playing, who has won what.
import { GAMES, isOnlineGame, type OnlineGameId } from '../kit/shared/games'
import { GROUPS_MAX, GROUP_MAX, MEMBERS_MAX, cleanTitle, type GroupClientMsg, type GroupState, type Place } from '../kit/shared/group'
import { cleanName, normalizeCode } from '../kit/shared/rooms'
import { isInt, isStr, parseObject } from './limits'

const DAY = 24 * 60 * 60 * 1000
export const SETTLE_MS = 15_000 // after a pick, pages are still loading: don't second-guess it

export interface Member {
  id: number
  clientId: string
  name: string
  wins: number
}

export interface GroupData {
  members: Member[]
  nextId: number
  game: OnlineGameId | null
  pickedAt: number
  playing: boolean
  lastActive: number
  title?: string
  moved?: string // the group's new code: this one only points there
}

/** Where each connected member is right now. */
export type Places = ReadonlyMap<number, Place>

export const freshGroup = (now: number): GroupData => ({ members: [], nextId: 1, game: null, pickedAt: 0, playing: false, lastActive: now })

const someoneAt = (places: Places, at: Place | null) => at !== null && [...places.values()].includes(at)

/** A round only blocks switching while someone is actually there playing it. */
export const isPlaying = (d: GroupData, places: Places) => d.playing && someoneAt(places, d.game)

/** Adds or refreshes a member. Null when the group is full of connected people. */
export function join(d: GroupData, clientId: string, name: string, places: Places): Member | null {
  const known = d.members.find((m) => m.clientId === clientId)
  if (known) {
    known.name = cleanName(name) || known.name
    return known
  }
  if (places.size >= GROUP_MAX) return null
  if (d.members.length >= MEMBERS_MAX) {
    // make room: the absent member with the fewest wins goes
    const gone = d.members.filter((m) => !places.has(m.id)).sort((a, b) => a.wins - b.wins)[0]
    if (!gone) return null
    d.members = d.members.filter((m) => m !== gone)
  }
  const member = { id: d.nextId++, clientId, name: cleanName(name) || 'Player', wins: 0 }
  d.members.push(member)
  return member
}

/** Someone opened a game page. It becomes the group's game unless friends are already in another one. */
export function arrive(d: GroupData, at: Place, others: Places, now: number) {
  if (at === 'hub' || at === d.game) return
  if (d.game && (now - d.pickedAt < SETTLE_MS || someoneAt(others, d.game))) return
  d.game = at
  d.playing = false
}

/** Moves the group to a game. False if a round is on, or there are too many people for it. */
export function pick(d: GroupData, game: OnlineGameId, places: Places, now: number): boolean {
  if (game !== d.game && isPlaying(d, places)) return false
  if (places.size > GAMES[game].seats.max) return false
  if (game !== d.game) d.playing = false
  d.game = game
  d.pickedAt = now
  return true
}

/** News from a game room: a round started, or ended (perhaps with a winner). */
export function report(d: GroupData, game: OnlineGameId, playing: boolean, winner: string | null) {
  d.game ??= game
  if (d.game === game) d.playing = playing
  const m = winner === null ? undefined : d.members.find((x) => x.clientId === winner)
  if (m) m.wins += 1
}

/** How long an empty group is remembered. One nobody joined or named isn't worth keeping. */
export const keepFor = (d: GroupData) => (d.members.length > 1 || d.title ? 90 : 1) * DAY

export const ownerOf = (d: GroupData) => d.members[0]?.id ?? 0 // who's been in it longest

/** Takes someone out. Only the owner can, only others, and never while friends are in a game. */
export function remove(d: GroupData, by: number, id: number, places: Places): boolean {
  if (by !== ownerOf(d) || by === id || [...places.values()].some((at) => at !== 'hub')) return false
  const left = d.members.filter((m) => m.id !== id)
  if (left.length === d.members.length) return false
  d.members = left
  return true
}

export const publicGroup = (code: string, d: GroupData, places: Places): GroupState => ({
  code,
  title: d.title ?? '',
  owner: ownerOf(d),
  members: d.members.map((m) => ({ id: m.id, name: m.name, wins: m.wins, at: places.get(m.id) ?? null })),
  game: d.game,
  playing: isPlaying(d, places),
})

export function parseGroupMsg(text: string): GroupClientMsg | null {
  const o = parseObject(text)
  if (!o) return null
  switch (o.t) {
    case 'hello':
      return isStr(o.clientId, 1) && isStr(o.name, 0) && (o.at === 'hub' || isOnlineGame(o.at))
        ? { t: 'hello', clientId: o.clientId, name: o.name, at: o.at }
        : null
    case 'pick':
      return isOnlineGame(o.game) ? { t: 'pick', game: o.game } : null
    case 'rename':
      return isStr(o.name, 0) ? { t: 'rename', name: o.name } : null
    case 'title':
      return isStr(o.title, 0) ? { t: 'title', title: cleanTitle(o.title) } : null
    case 'remove':
      return isInt(o.id, 1, 1e9) ? { t: 'remove', id: o.id } : null
    case 'leave':
      return { t: 'leave' }
    default:
      return null
  }
}

/** POST /api/groups: whose list, and which groups. */
export function parsePeek(text: string): { clientId: string; codes: string[] } | null {
  const o = parseObject(text)
  if (!o || !isStr(o.clientId, 1) || !Array.isArray(o.codes) || o.codes.length > GROUPS_MAX) return null
  const codes = o.codes.filter((c): c is string => typeof c === 'string' && normalizeCode(c) === c)
  return codes.length === o.codes.length ? { clientId: o.clientId, codes: [...new Set(codes)] } : null
}
