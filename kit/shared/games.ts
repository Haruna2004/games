// The catalogue. Add a game here and it shows up in the hub, and (if it has seats) in group rooms.
export interface GameInfo {
  solo?: true // can also be played alone
  name: string
  blurb: string
  seats: { min: number; max: number } | null // online seats; null = solo game
}

export const GAMES = {
  whot: { name: 'Whot', blurb: 'The classic card game', seats: { min: 2, max: 4 } },
  stitchfour: { name: 'Stitch Four', blurb: 'Four in a row', seats: { min: 2, max: 2 } },
  ludo: { name: 'Ludo', blurb: 'Race four pieces home', seats: { min: 2, max: 4 } },
  chess: { name: 'Chess', blurb: 'The old game, embroidered', seats: { min: 2, max: 2 } },
  scribble: { name: 'Scribble', blurb: 'Build words from letter tiles', seats: { min: 2, max: 4 } },
  checkers: { name: 'Checkers', blurb: 'Jump, and jump again', seats: { min: 2, max: 2 } },
  snakes: { name: 'Snakes and Ladders', blurb: 'Pure luck', seats: { min: 2, max: 4 } },
  tictactoe: { name: 'Tic-tac-toe', blurb: 'Three in a row', seats: { min: 2, max: 2 } },
  fabricman: { name: 'Fabricman', blurb: 'A maze chase', seats: { min: 2, max: 2 }, solo: true },
  dots: { name: 'Dots and Boxes', blurb: 'Close a box, keep a patch', seats: { min: 2, max: 4 } },
  ayo: { name: 'Ayo', blurb: 'Sow the seeds, take the most', seats: { min: 2, max: 2 } },
  knowme: { name: 'Do You Know Me', blurb: 'Guess what they said', seats: { min: 2, max: 2 } },
  memory: { name: 'Memory Match', blurb: 'Find the pairs', seats: { min: 2, max: 4 }, solo: true },
  daily: { name: 'Daily Word', blurb: 'One word, six tries', seats: null },
  jigsaw: { name: 'Jigsaw', blurb: 'Piece a picture together', seats: { min: 2, max: 8 }, solo: true },
  solitaire: { name: 'Solitaire', blurb: 'The card game for one', seats: null },
  colour: { name: 'Colour by Stitch', blurb: 'Fill a picture, stitch by stitch', seats: null },
  untangle: { name: 'Untangle', blurb: 'Pull the threads apart', seats: null },
  chalk: { name: 'Chalk', blurb: 'One draws, the rest guess', seats: { min: 3, max: 8 } },
  needle: { name: 'Stitch Together', blurb: 'Two hands, one needle', seats: { min: 2, max: 2 } },
} as const satisfies Record<string, GameInfo>

export type GameId = keyof typeof GAMES
export type OnlineGameId = { [K in GameId]: (typeof GAMES)[K]['seats'] extends null ? never : K }[GameId]
/** Games that can pair strangers. The others are for friends only. */
const FRIENDS_ONLY = ['fabricman', 'knowme', 'jigsaw', 'chalk', 'needle'] as const
export type MatchGameId = Exclude<OnlineGameId, (typeof FRIENDS_ONLY)[number]>

export const GAME_IDS = Object.keys(GAMES) as GameId[]
export const ONLINE_GAMES = GAME_IDS.filter((g) => GAMES[g].seats) as OnlineGameId[]
export const isOnlineGame = (v: unknown): v is OnlineGameId => ONLINE_GAMES.includes(v as OnlineGameId)

export const isMatchGame = (v: unknown): v is MatchGameId => isOnlineGame(v) && !(FRIENDS_ONLY as readonly string[]).includes(v)

/** "2 players", "2 to 4 players", "Solo" */
export function seatsLabel(g: GameId): string {
  const s: GameInfo['seats'] = GAMES[g].seats
  return !s ? 'Solo' : s.min === s.max ? `${s.max} players` : `${s.min} to ${s.max} players`
}

/** When there are more friends than seats. */
export const turnsLabel = (g: GameId) => `${GAMES[g].seats?.max} at a time, take turns`
