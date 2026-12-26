// The catalogue. Add a game here and it shows up in the hub, and (if it has seats) in group rooms.
export interface GameInfo {
  solo?: true // also has a game of its own for one player
  name: string
  blurb: string
  seats: { min: number; max: number } | null // online seats; null = solo game
}

export const GAMES = {
  whot: { name: 'Whot', blurb: 'The classic card game', seats: { min: 2, max: 4 } },
  stitchfour: { name: 'Stitch Four', blurb: 'Four in a row', seats: { min: 2, max: 2 } },
  ludo: { name: 'Ludo', blurb: 'Race four pieces home', seats: { min: 2, max: 4 } },
  chess: { name: 'Chess', blurb: 'The old game, embroidered', seats: { min: 2, max: 2 } },
  patchwords: { name: 'Patchwords', blurb: 'Crossword game with letter patches', seats: { min: 2, max: 4 } },
  checkers: { name: 'Checkers', blurb: 'Jump, and jump again', seats: { min: 2, max: 2 } },
  snakes: { name: 'Snakes and Ladders', blurb: 'Pure luck', seats: { min: 2, max: 4 } },
  tictactoe: { name: 'Tic-tac-toe', blurb: 'Three in a row', seats: { min: 2, max: 2 } },
  fabricman: { name: 'Fabricman', blurb: 'A maze chase', seats: { min: 2, max: 2 }, solo: true },
} as const satisfies Record<string, GameInfo>

export type GameId = keyof typeof GAMES
export type OnlineGameId = { [K in GameId]: (typeof GAMES)[K]['seats'] extends null ? never : K }[GameId]
/** Games that can pair strangers. Fabricman is for friends only. */
export type MatchGameId = Exclude<OnlineGameId, 'fabricman'>

export const GAME_IDS = Object.keys(GAMES) as GameId[]
export const ONLINE_GAMES = GAME_IDS.filter((g) => GAMES[g].seats) as OnlineGameId[]
export const isOnlineGame = (v: unknown): v is OnlineGameId => ONLINE_GAMES.includes(v as OnlineGameId)

export const isMatchGame = (v: unknown): v is MatchGameId => isOnlineGame(v) && v !== 'fabricman'

/** "2 players", "2 to 4 players", "Solo" */
export function seatsLabel(g: GameId): string {
  const s: GameInfo['seats'] = GAMES[g].seats
  return !s ? 'Solo' : s.min === s.max ? `${s.max} players` : `${s.min} to ${s.max} players`
}
