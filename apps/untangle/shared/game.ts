// Untangle: buttons joined by threads. Move them until no two threads cross.
import type { Rules, TableState, TableView } from '../../../kit/shared/table'

export type Pin = [number, number] // 0 to 1
export type Thread = [number, number]
export type Action = { t: 'move'; i: number; x: number; y: number }
export interface State extends TableState {
  level: number
  pins: Pin[]
  threads: Thread[]
}
export type View = State & TableView

const EDGE = 0.05
const CLEAR = 0.028 // a thread this close to a button it isn't tied to still counts as tangled

const turn = (a: Pin, b: Pin, c: Pin) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
export const cross = (a: Pin, b: Pin, c: Pin, d: Pin) => turn(a, b, c) * turn(a, b, d) < 0 && turn(c, d, a) * turn(c, d, b) < 0
export function off(p: Pin, a: Pin, b: Pin) {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]]
  const t = Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)))
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy)
}

/** For each thread, whether it's caught on anything. */
export function tangled(pins: Pin[], threads: Thread[], clear = CLEAR): boolean[] {
  const bad = threads.map(() => false)
  threads.forEach(([a, b], i) => {
    for (let j = i + 1; j < threads.length; j++) {
      const [c, d] = threads[j]
      if (a === c || a === d || b === c || b === d) continue
      if (cross(pins[a], pins[b], pins[c], pins[d])) bad[i] = bad[j] = true
    }
    if (!bad[i]) bad[i] = pins.some((p, k) => k !== a && k !== b && off(p, pins[a], pins[b]) < clear)
  })
  return bad
}

export const size = (level: number) => Math.min(24, 5 + Math.floor((level - 1) * 0.75))

/** Same seed, same numbers, everywhere. */
function rng(seed: number) {
  let a = seed | 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** The same level is the same puzzle for everyone. Made untangled first, so it can always be done. */
export function makeLevel(level: number): Pick<State, 'pins' | 'threads'> {
  const rand = rng(level * 7919 + 13)
  const n = size(level)
  const gap = 0.66 / Math.sqrt(n)
  let flat: Pin[] = []
  for (let wide = gap; flat.length < n; wide *= 0.98) {
    flat = []
    for (let tries = 0; tries < 900 && flat.length < n; tries++) {
      const p: Pin = [0.08 + rand() * 0.84, 0.08 + rand() * 0.84]
      if (flat.every((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) > wide)) flat.push(p)
    }
  }
  // every thread that fits, short ones first
  const all: Thread[] = flat.flatMap((_, a) => flat.map((__, b): Thread => [a, b])).filter(([a, b]) => a < b)
  const long = ([a, b]: Thread) => Math.hypot(flat[a][0] - flat[b][0], flat[a][1] - flat[b][1])
  let threads: Thread[] = []
  for (const t of all.sort((p, q) => long(p) - long(q))) {
    const [a, b] = t
    if (flat.some((p, k) => k !== a && k !== b && off(p, flat[a], flat[b]) < CLEAR * 1.6)) continue
    if (threads.some(([c, d]) => a !== c && a !== d && b !== c && b !== d && cross(flat[a], flat[b], flat[c], flat[d]))) continue
    threads.push(t)
  }
  // thin them out: more are left on harder levels, never fewer than two on a button
  const want = Math.round(n * Math.min(2, 1.25 + level * 0.025))
  const ties = (k: number) => threads.filter((t) => t.includes(k)).length
  for (let i = 0; i < 400 && threads.length > want; i++) {
    const t = threads[Math.floor(rand() * threads.length)]
    if (ties(t[0]) > 2 && ties(t[1]) > 2) threads = threads.filter((x) => x !== t)
  }
  // round in a ring, in whatever order tangles most
  let best: Pin[] = []
  let most = -1
  for (let i = 0; i < 24; i++) {
    const order = flat.map((_, k) => k)
    for (let k = n - 1; k > 0; k--) {
      const j = Math.floor(rand() * (k + 1))
      ;[order[k], order[j]] = [order[j], order[k]]
    }
    const pins = flat.map((_, k): Pin => [round(0.5 + 0.41 * Math.cos((order[k] / n) * Math.PI * 2 - Math.PI / 2)), round(0.5 + 0.41 * Math.sin((order[k] / n) * Math.PI * 2 - Math.PI / 2))])
    const bad = tangled(pins, threads).filter(Boolean).length
    if (bad > most) [best, most] = [pins, bad]
  }
  return { pins: best, threads }
}

const round = (v: number) => Math.round(v * 1000) / 1000
const keepIn = (v: number) => round(Math.min(1 - EDGE, Math.max(EDGE, v)))
export const newLevel = (level: number): State => ({ active: [true], starter: 0, turn: 0, ply: 0, result: null, level, ...makeLevel(level) })

export const rules: Rules<State, Action, View> = {
  seats: 1,
  turnMs: 0,
  strikes: 0,
  newGame: () => newLevel(1),
  parse: () => null, // never online
  legal: (s, _, a) => !s.result && a.i in s.pins && Number.isFinite(a.x) && Number.isFinite(a.y),
  apply(s, _, a) {
    const pins = s.pins.map((p, i): Pin => (i === a.i ? [keepIn(a.x), keepIn(a.y)] : p))
    const free = !tangled(pins, s.threads).some(Boolean)
    return { ...s, ply: s.ply + 1, pins, result: free ? { winner: 0, reason: 'solved' } : null }
  },
  timeout: (s) => s,
  dropOut: (s) => s,
  view: (s, seat) => ({ ...s, seat }),
}

export function resume(o: unknown): State | null {
  const s = o as State | null
  if (typeof s !== 'object' || !s || s.result || !Number.isInteger(s.level) || s.level < 1 || !Array.isArray(s.pins)) return null
  const now = newLevel(s.level)
  const ok = s.pins.length === now.pins.length && s.pins.every((p) => Array.isArray(p) && p.length === 2 && p.every((v) => typeof v === 'number' && v >= 0 && v <= 1))
  return ok ? { ...now, pins: s.pins, ply: Number(s.ply) || 0 } : null
}
