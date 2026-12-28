// Colour by stitch: a picture in 40 by 40 squares. Pick a thread, sew every square with its number.
import type { Rules, TableState, TableView } from '../../../kit/shared/table'
import { SCENE_IDS, type SceneId } from '../../../kit/pictures/scenes'
import patterns from '../../../kit/pictures/patterns.json'

export const N = 40
const ALL = N * N

export interface Pattern {
  tones: string[]
  cells: number[] // which tone each square is
}
export const PATTERNS = Object.fromEntries(
  Object.entries(patterns).map(([id, p]) => {
    // only the tones that are really there, the most used first
    const used = p.tones.map((_, i) => [i, [...p.cells].filter((c) => parseInt(c, 36) === i).length]).filter(([, n]) => n).sort((a, b) => b[1] - a[1])
    const place = new Map(used.map(([i], k) => [i, k]))
    return [id, { tones: used.map(([i]) => p.tones[i]), cells: [...p.cells].map((c) => place.get(parseInt(c, 36))!) }]
  }),
) as Record<SceneId, Pattern>

/** 1600 yes-or-nos, small enough to keep one for every picture. */
export const pack = (sewn: string) => sewn.replace(/[01]{4}/g, (b) => parseInt(b, 2).toString(16))
export const unpack = (hex: string | undefined) => (hex && /^[0-9a-f]{400}$/.test(hex) ? hex.replace(/./g, (h) => parseInt(h, 16).toString(2).padStart(4, '0')) : '0'.repeat(ALL))

export type Action = { t: 'pick'; pic: SceneId; sewn: string } | { t: 'sew'; cells: number[] } | { t: 'shelve' }
export interface State extends TableState {
  pic: SceneId | null
  sewn: string // '1' for each finished square
}
export type View = State & TableView

export const count = (sewn: string) => sewn.split('1').length - 1
export const percent = (sewn: string) => {
  const n = count(sewn)
  return n === ALL ? 100 : Math.min(99, Math.round((n / ALL) * 100))
}
/** How many squares are left for each thread. */
export function left(s: Pick<State, 'pic' | 'sewn'>): number[] {
  if (!s.pic) return []
  const { tones, cells } = PATTERNS[s.pic]
  const n = tones.map(() => 0)
  for (let i = 0; i < ALL; i++) if (s.sewn[i] === '0') n[cells[i]]++
  return n
}

const blank = '0'.repeat(ALL)
const isSewn = (v: unknown): v is string => typeof v === 'string' && v.length === ALL && /^[01]+$/.test(v)

export const rules: Rules<State, Action, View> = {
  seats: 1,
  turnMs: 0,
  strikes: 0,
  live: true, // a finger can sew faster than the screen redraws
  newGame: (active, starter) => ({ active, starter, turn: starter, ply: 0, result: null, pic: null, sewn: blank }),
  parse: () => null, // never online
  legal: (s, _, a) => !s.result && (a.t === 'pick' ? !s.pic && SCENE_IDS.includes(a.pic) && isSewn(a.sewn) : !!s.pic),
  apply(s, _, a) {
    const next = { ...s, ply: s.ply + 1 }
    if (a.t === 'pick') return { ...next, pic: a.pic, sewn: a.sewn === '1'.repeat(ALL) ? blank : a.sewn }
    if (a.t === 'shelve') return { ...next, pic: null, sewn: blank }
    const sewn = [...s.sewn]
    for (const c of a.cells) if (c in sewn) sewn[c] = '1'
    next.sewn = sewn.join('')
    return next.sewn.includes('0') ? next : { ...next, result: { winner: 0, reason: 'cleared' } }
  },
  timeout: (s) => s,
  dropOut: (s) => s,
  view: (s, seat) => ({ ...s, seat }),
}

export function resume(o: unknown): State | null {
  const s = o as State | null
  return typeof s === 'object' && s && s.pic && !s.result && SCENE_IDS.includes(s.pic) && isSewn(s.sewn) ? s : null
}
