// What a game hands to TableGame.
import type { ComponentType, ReactNode } from 'react'
import type { createSettings, Level, Mode } from '../lib/settings'
import type { Theme } from '../lib/theme'
import type { Rules, Seat, TableState, TableView } from '../shared/table'
import type { Pieces } from '../ui/OnlineSheet'
import type { GameId } from '../shared/games'
import type { LevelInfo } from './Dialogs'

export interface TableExtra {
  players: { bot: number; local: number } // seats at the table, you included
  best?: number // alone: your record
}
export type TableSettings = ReturnType<typeof createSettings<TableExtra>>

export interface BoardProps<A, V> {
  view: V
  /** Changes with every new game. */
  gameKey: string
  theme: Theme
  /** Your seat; in pass & play, null. */
  me: Seat | null
  online: boolean
  canAct: boolean
  /** Online: when the clock runs out, on this device's own clock. */
  deadline: number | null
  /** In live games on one phone, say who is acting. */
  act: (a: A, seat?: Seat) => void
  /** Starts over: a new deal, the next level. */
  restart: () => void
  nameOf: (s: Seat) => string
  toast: (msg: string) => void
  opponents: ReactNode
  /** Goes over the board: waiting for friends and the like. */
  over: ReactNode
  /** Goes over your hidden things while the phone is being passed. */
  cover: ReactNode
}

export interface TableDef<S extends TableState, A, V extends TableView> {
  id: GameId
  rules: Rules<S, A, V>
  settings: TableSettings
  Board: ComponentType<BoardProps<A, V>>
  Help: ComponentType<{ theme: Theme }>
  pieces: Pieces
  /** Leave out for games of pure luck. */
  levels?: LevelInfo
  bots?: string[] // names for seats 1 and up
  /** 2 to 4 at the table. Leave out for games that are always two. */
  sizes?: true
  /** Can be played with nobody else. What the status line says then. Without `bots`, it's always alone. */
  alone?: string
  /** Only some ways to play, in their own words. The first is where it opens. Leave out for all three. */
  modes?: Partial<Record<Mode, { label: string; blurb: string }>>
  /** No Find a player. */
  friendsOnly?: true
  /** Everyone wins or loses together: `finish` words the result. */
  together?: true
  /** A new game on this device, if it needs more than the seats: today's word, your level. */
  deal?: () => S
  /** Kept on this device between visits. Gives back what was kept if it's still good. */
  save?: (o: unknown) => S | null
  /** Nothing to start over: no New game in the menu. */
  fixed?: true
  /** Players hide things from each other, so the phone needs a cover in pass & play. */
  secret?: true
  /** Moves can be taken back against the computer and in pass & play. */
  undo?: true
  /** In the middle of a turn made of several actions: taking back goes to its start. */
  midTurn?: (s: S) => boolean
  /** The status line, instead of whose turn it is. */
  status?: (v: V, me: Seat | null, nameOf: (s: Seat) => string) => string
  words: { invite: string; create: string; forfeit: string; share: string }

  bot?: (v: V, level: Level, signal: AbortSignal) => Promise<A>
  /** Used if the computer's worker dies, so a game never stalls. */
  fallback?: (v: V) => A
  /** The only thing you could do anyway: done for you after a moment. */
  auto?: (v: V) => { a: A; after: number } | null
  /** Shows your own online action before the room has answered. */
  optimistic?: (v: V, a: A) => V

  /** Thread colour of a seat, 0 to 3. */
  tone: (v: V, s: Seat) => number
  swatch?: (v: V, s: Seat, theme: Theme) => string
  /** The small line on a player's label. */
  tag: (v: V, s: Seat) => string
  /** Sounds and callouts for what just happened. `quiet`: your own online move, already heard. */
  react: (v: V, ctx: { me: Seat | null; quiet: boolean; say: (s: Seat, text: string) => void; toast: (msg: string) => void; nameOf: (s: Seat) => string }) => void
  /** Why it ended, for the result card. */
  reason: (v: V, nameOf: (s: Seat) => string) => string
  /** The result card when nobody beats anybody. `button` replaces Play again. */
  finish?: (v: V, toast: (msg: string) => void) => { title: string; text: string; button?: { label: string; run?: () => void } }
  totals?: (v: V) => { seat: Seat; n: number }[]
}
