// Jigsaw: a picture cut into n by n pieces. No turns: anyone picks up any loose piece. Near its place, it sews itself in.
import { SCENE_IDS, type SceneId } from '../../../kit/pictures/scenes'
import { type Rand, type Rules, type Seat, type TableState, type TableView } from '../../../kit/shared/table'

export const SIZES = [4, 6, 8, 10] as const
export const SNAP = 0.4 // of a piece

export type Action =
  | { t: 'pick'; pic: SceneId; n: number }
  | { t: 'take'; p: number }
  | { t: 'move'; p: number; x: number; y: number }
  | { t: 'drop'; p: number; x: number; y: number }
  | { t: 'back'; p: number } // to the tray

export interface State extends TableState {
  pic: SceneId | null // null: still choosing
  n: number
  cut: number // seed: how the edges curve, and the order in the tray
  at: ([number, number] | null)[] // top left corner, in boards; null = in the tray
  by: (Seat | null)[] // who sewed it in
  held: (Seat | null)[]
}
export type View = State & TableView

export const homeOf = (p: number, n: number): [number, number] => [(p % n) / n, Math.floor(p / n) / n]
export const isEdge = (p: number, n: number) => p % n === 0 || p % n === n - 1 || p < n || p >= n * (n - 1)
export const sewn = (s: State, seat?: Seat) => s.by.filter((b) => (seat === undefined ? b !== null : b === seat)).length
const near = (p: number, n: number, x: number, y: number) => {
  const [hx, hy] = homeOf(p, n)
  return Math.hypot(x - hx, y - hy) < SNAP / n
}

/** The order pieces lie in the tray: the same for everyone. */
export function trayOrder(count: number, cut: number): number[] {
  const order = Array.from({ length: count }, (_, i) => i)
  let r = cut || 1
  for (let i = count - 1; i > 0; i--) {
    r = (Math.imul(r, 48271) >>> 0) % 2147483647
    const j = r % (i + 1)
    ;[order[i], order[j]] = [order[j], order[i]]
  }
  return order
}

const round = (v: number) => Math.round(v * 1000) / 1000
const isAt = (v: unknown): v is number => typeof v === 'number' && v >= -1 && v <= 2
const swap = <T,>(list: T[], i: number, v: T) => list.map((x, k) => (k === i ? v : x))
const free = (s: State, seat: Seat) => s.held.map((h) => (h === seat ? null : h))

export const rules: Rules<State, Action, View> = {
  seats: 8,
  turnMs: 0,
  strikes: 0,
  live: true,
  carryOn: true,
  noPause: true,
  clock: () => null,

  newGame: (active, starter, rand: Rand = Math.random) => ({ active, starter, turn: starter, ply: 0, result: null, pic: null, n: 0, cut: Math.floor(rand() * 1e9), at: [], by: [], held: [] }),

  parse(o) {
    const a = o as Extract<Action, { t: 'move' }> & { pic: SceneId; n: number }
    if (typeof a !== 'object' || !a) return null
    if ((a.t as string) === 'pick') return SCENE_IDS.includes(a.pic) && (SIZES as readonly number[]).includes(a.n) ? { t: 'pick', pic: a.pic, n: a.n } : null
    if (!Number.isInteger(a.p) || a.p < 0 || a.p >= 100) return null
    if ((a.t as string) === 'take' || (a.t as string) === 'back') return { t: a.t as unknown as 'take', p: a.p }
    return (a.t === 'move' || (a.t as string) === 'drop') && isAt(a.x) && isAt(a.y) ? { t: a.t, p: a.p, x: round(a.x), y: round(a.y) } : null
  },

  legal(s, seat, a) {
    if (s.result || !s.active[seat]) return false
    if (a.t === 'pick') return !s.pic
    if (a.p >= s.by.length || s.by[a.p] !== null) return false
    return a.t === 'take' ? s.held[a.p] === null : s.held[a.p] === seat
  },

  apply(s, seat, a) {
    const next = { ...s, ply: s.ply + 1 }
    if (a.t === 'pick') {
      const none = Array(a.n * a.n).fill(null)
      return { ...next, pic: a.pic, n: a.n, at: none, by: none, held: none }
    }
    if (a.t === 'take') return { ...next, held: swap(free(s, seat), a.p, seat) }
    if (a.t === 'move') return { ...next, at: swap(s.at, a.p, [a.x, a.y]) }
    const held = swap(s.held, a.p, null)
    if (a.t === 'back') return { ...next, held, at: swap(s.at, a.p, null) }
    if (!near(a.p, s.n, a.x, a.y)) return { ...next, held, at: swap(s.at, a.p, [a.x, a.y]) }
    const by = swap(s.by, a.p, seat)
    return { ...next, held, by, at: swap(s.at, a.p, homeOf(a.p, s.n)), result: by.every((b) => b !== null) ? { winner: null, reason: 'solved' } : null }
  },

  timeout: (s) => s,

  dropOut(s, seat) {
    const active = s.active.map((on, i) => on && i !== seat)
    return { ...s, ply: s.ply + 1, active, held: free(s, seat), result: s.result ?? (active.some(Boolean) ? null : { winner: null, reason: 'forfeit' }) }
  },
  join: (s, seat) => ({ ...s, ply: s.ply + 1, active: s.active.map((on, i) => on || i === seat) }),

  view: (s, seat) => ({ ...s, seat }),
  quiet: (_, after, a) => a.t !== 'pick' && !after.result,
  follow: (v, seat, a) => (rules.legal(v, seat, a) ? { ...rules.apply(v, seat, a), seat: v.seat } : v),
}

/** What was kept on this device, with nothing left in the hand. */
export function resume(o: unknown): State | null {
  const s = o as State | null
  if (typeof s !== 'object' || !s || !s.pic || s.result || !SCENE_IDS.includes(s.pic) || !(SIZES as readonly number[]).includes(s.n)) return null
  const lists = [s.at, s.by, s.held]
  return lists.every((l) => Array.isArray(l) && l.length === s.n * s.n) ? { ...s, held: s.held.map(() => null) } : null
}
