// Messages between the browser and an online room (server/fabricman/room.ts). JSON over one WebSocket.
// The server runs the real game; the browser predicts its own hero and draws the rest.
import type { Game, GameEvent, MothMode, Phase } from '../game/game'
import type { BonusKind, Difficulty } from '../game/levels'
import type { HoldMsg, HoldState } from '../../../../kit/shared/hold'
import type { WatchState } from '../../../../kit/shared/watch'
import type { Dir } from '../game/maze'

export const ROOM_PATH = '/parties/fabric-room/' // + code, upgraded to a WebSocket
export const SNAP_EVERY = 3 // server ticks per snapshot: 20 a second
export const ELSEWHERE = 'Opened elsewhere' // close reason: the seat moved to a newer tab

export type Seat = 0 | 1
export type RoomStatus = 'waiting' | 'playing' | 'over'

export interface RoomInfo extends HoldState, WatchState {
  code: string
  status: RoomStatus
  /** Who is in each seat right now. */
  seats: [SeatInfo | null, SeatInfo | null]
  /** Head-to-head this room: wins per seat and draws. Resets when a seat changes hands. */
  tally: [number, number, number]
  rematch: [boolean, boolean]
  penalty: number
  difficulty: Difficulty
  /** Last round's result: winning seat, null for a draw, undefined before the first. */
  result?: { winner: Seat | null; reason: 'score' | 'forfeit' | 'stopped' }
}

export interface SeatInfo {
  name: string
  connected: boolean
}

export type ClientMsg =
  | { t: 'hello'; clientId: string; name: string; penalty?: number; difficulty?: Difficulty }
  | { t: 'dir'; d: Dir; seq: number }
  | { t: 'rematch' }
  | { t: 'leave' }
  | HoldMsg
  | { t: 'ping'; at: number }

export type ServerMsg =
  | { t: 'room'; room: RoomInfo; you: Seat | null; watch?: number } // you: null while watching
  | { t: 's'; snap: Snap }
  | { t: 'pong'; at: number; tick: number }
  | { t: 'error'; code: 'full'; message: string }

// ---------- snapshots ----------

const MODES: MothMode[] = ['pen', 'leaving', 'active', 'eaten', 'entering']
const PHASES: Phase[] = ['title', 'ready', 'play', 'eatpause', 'dying', 'clear', 'over']

/** x, y, dir, want (-1 none), moving, stall, walk, score, lives, safe, dying, out, combo, ack */
export type HeroSnap = number[]
/** x, y, dir, mode, fright, t */
export type MothSnap = number[]

export interface Snap {
  tick: number
  phase: number
  phaseT: number
  readyLeft: number
  frightT: number
  powered: number // -1 none
  left: number
  pel: string // base64 bitmap of present pellets
  bonus: [BonusKind, number] | null
  heroes: HeroSnap[]
  moths: MothSnap[]
  pops: number[][] // x, y, points, t
  ev: GameEvent[]
}

const r3 = (n: number) => Math.round(n * 1000) / 1000

export function packPellets(present: Uint8Array): string {
  const bytes = new Uint8Array(Math.ceil(present.length / 8))
  for (let i = 0; i < present.length; i++) if (present[i]) bytes[i >> 3] |= 1 << (i & 7)
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin)
}

export function unpackPellets(s: string, into: Uint8Array) {
  const bin = atob(s)
  for (let i = 0; i < into.length; i++) into[i] = (bin.charCodeAt(i >> 3) >> (i & 7)) & 1
}

export function snapshot(g: Game, tick: number, acks: number[], ev: GameEvent[]): Snap {
  return {
    tick,
    phase: PHASES.indexOf(g.phase),
    phaseT: r3(g.phaseT),
    readyLeft: r3(g.readyLeft),
    frightT: r3(g.frightT),
    powered: g.powered ?? -1,
    left: g.left,
    pel: packPellets(g.present),
    bonus: g.bonus ? [g.bonus.kind, r3(g.bonus.t)] : null,
    heroes: g.players.map((p, i) => {
      const h = p.hero
      return [r3(h.x), r3(h.y), h.dir, h.want ?? -1, h.moving ? 1 : 0, r3(h.stall), r3(h.walk), p.score, p.lives, r3(p.safe), r3(p.dying), p.out ? 1 : 0, p.combo, acks[i] ?? 0]
    }),
    moths: g.moths.map((m) => [r3(m.x), r3(m.y), m.dir, MODES.indexOf(m.mode), m.fright ? 1 : 0, r3(m.t)]),
    pops: g.popups.map((p) => [r3(p.x), r3(p.y), p.points, r3(p.t)]),
    ev,
  }
}

/** Copy a snapshot's non-positional state onto a local Game used as a view. */
export function applyState(g: Game, s: Snap) {
  g.phase = PHASES[s.phase] ?? 'play'
  g.phaseT = s.phaseT
  g.readyLeft = s.readyLeft
  g.frightT = s.frightT
  g.powered = s.powered < 0 ? null : s.powered
  g.left = s.left
  unpackPellets(s.pel, g.present)
  g.bonus = s.bonus ? { kind: s.bonus[0], t: s.bonus[1] } : null
  g.popups = s.pops.map(([x, y, points, t]) => ({ x, y, points, t }))
  s.heroes.forEach((h, i) => {
    const p = g.players[i]
    if (!p) return
    p.score = h[7]
    p.lives = h[8]
    p.safe = h[9]
    p.dying = h[10]
    p.out = h[11] === 1
    p.combo = h[12]
  })
  s.moths.forEach((m, i) => {
    const o = g.moths[i]
    if (!o) return
    o.dir = m[2] as Dir
    o.mode = MODES[m[3]] ?? 'active'
    o.fright = m[4] === 1
    o.t = m[5]
  })
}

/** Set a hero's movement state from a snapshot (for reconciling the predicted hero). */
export function applyHero(g: Game, who: number, h: HeroSnap) {
  const hero = g.players[who].hero
  hero.x = hero.px = h[0]
  hero.y = hero.py = h[1]
  hero.dir = h[2] as Dir
  hero.want = h[3] < 0 ? null : (h[3] as Dir)
  hero.moving = h[4] === 1
  hero.stall = h[5]
  hero.walk = h[6]
}
