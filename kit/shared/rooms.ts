// What every online game shares: room codes, player names and the matchmaking lobby.
export const NAME_MAX = 20
export const RECONNECT_MS = 60_000

// Matchmaking (server/lobby.ts): one lobby instance per game, named after the game.
export const LOBBY_PARTY = 'lobby' // kebab-case of the Lobby binding
export const SEEK_TIMEOUT_MS = 5 * 60_000 // seekers are dropped after this
export const REPAIR_MS = 2 * 60_000 // don't re-pair the same two players within this...
export const REPAIR_WAIT_MS = 15_000 // ...unless both have waited this long

// Room codes avoid look-alike characters (0/O, 1/I/L).
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
export const CODE_LENGTH = 6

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
