// Chalk: one draws a word, the rest race to guess it. The word never leaves the room until you've found it.
import type { Rand, Rules, Seat, TableState, TableView } from '../../../kit/shared/table'
import { seatsOf } from '../../../kit/shared/table'
import { WORDS } from './words'

export const PICK_MS = 15_000
export const STEPS_MS = [40_000, 20_000, 20_000] // a hint after the first and the second
export const SHOW_MS = 6000
export const ERASER = 8
const MAX_NUMBERS = 12_000 // in one drawing
const MAX_SAID = 14

export interface Line {
  c: number // chalk colour, or the eraser
  w: number // 0 thin to 2 thick
  p: number[] // x, y, x, y… 0 to 1000
}
export type Action =
  | { t: 'choose'; i: number }
  | { t: 'line'; c: number; w: number; p: number[] }
  | { t: 'more'; p: number[] } // carries the last line on
  | { t: 'undo' }
  | { t: 'clear' }
  | { t: 'guess'; word: string } // letters only

export interface State extends TableState {
  phase: 'pick' | 'draw' | 'show'
  queue: Seat[] // who draws, this turn first
  round: number // turns so far
  choices: string[]
  word: string | null
  step: number
  seed: number // which letters the hints show
  ink: Line[]
  wipes: number // goes up whenever ink is taken away
  found: Seat[] // in order
  said: { seat: Seat; word: string | null }[] // null: found it
  close: { seat: Seat; word: string } | null
  points: number[]
  used: string[]
}
export interface View extends TableView, Omit<State, 'seed' | 'used'> {
  mask: string // the word as you may see it: '.' for a hidden letter
}

export const plain = (w: string) => w.replace(/ /g, '')
export const prize = (place: number) => Math.max(4, 10 - 2 * place)
export const PER_FINDER = 3
/** What everyone got out of this turn. */
export const gains = (s: Pick<State, 'found' | 'turn'>): { seat: Seat; n: number }[] =>
  s.found.length ? [...s.found.map((seat, i) => ({ seat, n: prize(i) })), { seat: s.turn, n: PER_FINDER * s.found.length }] : []

/** One letter wrong, or two swapped. */
export function almost(guess: string, word: string) {
  if (guess.length !== word.length || word.length < 4) return false
  const off = [...word].flatMap((c, i) => (c === guess[i] ? [] : [i]))
  return off.length === 1 || (off.length === 2 && off[1] === off[0] + 1 && guess[off[0]] === word[off[1]] && guess[off[1]] === word[off[0]])
}

export function mask(word: string, step: number, seed: number) {
  const spots = [...word].flatMap((c, i) => (c === ' ' ? [] : [i]))
  const n = spots.length < 5 ? Math.max(0, step - 1) : step * (spots.length > 8 ? 2 : 1)
  let r = seed || 1
  const shown = new Set<number>()
  while (shown.size < n) {
    r = (Math.imul(r, 48271) >>> 0) % 2147483647 || 1
    shown.add(spots[r % spots.length])
  }
  return [...word].map((c, i) => (c === ' ' || shown.has(i) ? c : '.')).join('')
}

const size = (ink: Line[]) => ink.reduce((n, l) => n + l.p.length, 0)
type Inked = Pick<State, 'ink' | 'wipes'>
function draw<T extends Inked>(s: T, a: Action): T {
  if (a.t === 'line') return { ...s, ink: [...s.ink, { c: a.c, w: a.w, p: a.p }] }
  if (a.t === 'more') return { ...s, ink: [...s.ink.slice(0, -1), { ...s.ink.at(-1)!, p: [...s.ink.at(-1)!.p, ...a.p] }] }
  return { ...s, wipes: s.wipes + 1, ink: a.t === 'undo' ? s.ink.slice(0, -1) : [] }
}
const mayDraw = (s: Pick<State, 'phase' | 'turn' | 'ink'>, seat: Seat, a: Action) =>
  s.phase === 'draw' && seat === s.turn && (a.t === 'line' ? size(s.ink) + a.p.length <= MAX_NUMBERS : s.ink.length > 0 && (a.t !== 'more' || size(s.ink) + a.p.length <= MAX_NUMBERS))

function begin(s: State, queue: Seat[], rand: Rand): State {
  const fresh = WORDS.filter((w) => !s.used.includes(w))
  const choices: string[] = []
  while (choices.length < 3) {
    const w = fresh[Math.floor(rand() * fresh.length)]
    if (!choices.includes(w)) choices.push(w)
  }
  return { ...s, ply: s.ply + 1, phase: 'pick', queue, turn: queue[0], round: s.round + 1, choices, used: [...s.used, ...choices], word: null, step: 0, seed: Math.floor(rand() * 2e9) + 1, ink: [], wipes: s.wipes + 1, found: [], said: [], close: null }
}
const start = (s: State, i: number): State => ({ ...s, ply: s.ply + 1, phase: 'draw', word: s.choices[i], choices: [] })

function next(s: State, rand: Rand): State {
  const queue = s.queue.slice(1).filter((q) => s.active[q])
  return queue.length ? begin(s, queue, rand) : finish(s, 'count')
}
function finish(s: State, reason: 'count' | 'forfeit'): State {
  const here = seatsOf(s.active)
  const top = Math.max(...here.map((i) => s.points[i]))
  const first = here.filter((i) => s.points[i] === top)
  return { ...s, ply: s.ply + 1, result: { winner: first.length === 1 && (top > 0 || reason === 'forfeit') ? first[0] : null, reason } }
}
/** Everyone has it, or time is up: count, and show the word. */
function settle(s: State): State {
  const points = [...s.points]
  for (const { seat, n } of gains(s)) points[seat] += n
  return { ...s, ply: s.ply + 1, phase: 'show', points, close: null }
}
const allFound = (s: State) => seatsOf(s.active).every((i) => i === s.turn || s.found.includes(i))

const isLine = (p: unknown): p is number[] => Array.isArray(p) && p.length >= 2 && p.length <= 120 && p.length % 2 === 0 && p.every((v) => Number.isInteger(v) && v >= 0 && v <= 1000)
const isUpTo = (v: unknown, max: number): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max

export const rules: Rules<State, Action, View> = {
  seats: 8,
  min: 3,
  turnMs: 0,
  strikes: 0,
  live: true,
  carryOn: true,

  clock: (s) => ({ key: `${s.round}${s.phase}${s.step}`, ms: s.phase === 'pick' ? PICK_MS : s.phase === 'show' ? SHOW_MS : STEPS_MS[s.step] }),

  newGame(active, starter, rand = Math.random) {
    const n = active.length
    const once = Array.from({ length: n }, (_, i) => (starter + i) % n).filter((i) => active[i])
    const queue = once.length <= 4 ? [...once, ...once] : once
    const s: State = { active, starter, turn: starter, ply: 0, result: null, phase: 'pick', queue, round: 0, choices: [], word: null, step: 0, seed: 1, ink: [], wipes: 0, found: [], said: [], close: null, points: active.map(() => 0), used: [] }
    return { ...begin(s, queue, rand), ply: 0 }
  },

  parse(o) {
    const a = o as Record<string, unknown> | null
    if (typeof a !== 'object' || !a) return null
    switch (a.t) {
      case 'choose':
        return isUpTo(a.i, 2) ? { t: 'choose', i: a.i } : null
      case 'line':
        return isUpTo(a.c, ERASER) && isUpTo(a.w, 2) && isLine(a.p) ? { t: 'line', c: a.c, w: a.w, p: a.p } : null
      case 'more':
        return isLine(a.p) ? { t: 'more', p: a.p } : null
      case 'undo':
      case 'clear':
        return { t: a.t }
      case 'guess':
        return typeof a.word === 'string' && /^[a-z]{2,20}$/.test(a.word) ? { t: 'guess', word: a.word } : null
    }
    return null
  },

  legal(s, seat, a) {
    if (s.result || !s.active[seat]) return false
    if (a.t === 'choose') return s.phase === 'pick' && seat === s.turn
    if (a.t === 'guess') return s.phase === 'draw' && seat !== s.turn && !s.found.includes(seat)
    return mayDraw(s, seat, a)
  },

  apply(s, seat, a) {
    if (a.t === 'choose') return start(s, a.i)
    if (a.t !== 'guess') return draw(s, a)
    const word = plain(s.word!)
    const right = a.word === word
    const after: State = {
      ...s,
      ply: s.ply + 1,
      said: [...s.said, { seat, word: right ? null : a.word }].slice(-MAX_SAID),
      found: right ? [...s.found, seat] : s.found,
      close: !right && almost(a.word, word) ? { seat, word: a.word } : null,
    }
    return right && allFound(after) ? settle(after) : after
  },

  timeout(s, rand = Math.random) {
    if (s.phase === 'pick') return start(s, 0)
    if (s.phase === 'show') return next(s, rand)
    return s.step < STEPS_MS.length - 1 ? { ...s, ply: s.ply + 1, step: s.step + 1, close: null } : settle(s)
  },

  dropOut(s, seat) {
    const active = s.active.map((on, i) => on && i !== seat)
    const gone: State = { ...s, ply: s.ply + 1, active, queue: [s.queue[0], ...s.queue.slice(1).filter((q) => q !== seat)] }
    if (s.result) return gone
    if (seatsOf(active).length < 2) return finish(gone, 'forfeit')
    if (seat === s.turn) return s.phase === 'draw' && s.found.length ? settle(gone) : s.phase === 'show' ? gone : next(gone, Math.random)
    return s.phase === 'draw' && allFound(gone) ? settle(gone) : gone
  },

  /** Straight in as a guesser, with a turn to draw at the end. */
  join: (s, seat) => ({ ...s, ply: s.ply + 1, active: s.active.map((on, i) => on || i === seat), queue: s.queue.slice(1).includes(seat) ? s.queue : [...s.queue, seat], points: s.points.map((n, i) => (i === seat ? 0 : n)) }),

  view(s, seat) {
    const { seed, used: _, ...rest } = s
    const knows = s.phase === 'show' || !!s.result || seat === s.turn || (seat !== null && s.found.includes(seat))
    return {
      ...rest,
      seat,
      word: knows ? s.word : null,
      choices: seat === s.turn ? s.choices : [],
      close: s.close?.seat === seat ? s.close : null,
      mask: s.word === null ? '' : knows ? s.word : mask(s.word, s.step, seed),
    }
  },

  // a near miss is told only to whoever made it, so that one goes the long way round
  quiet: (before, after, a) => a.t !== 'choose' && !after.close && before.phase === after.phase && before.found.length === after.found.length,
  follow(v, seat, a) {
    if (a.t === 'choose' || v.result || !v.active[seat]) return v
    if (a.t !== 'guess') return mayDraw(v, seat, a) ? draw(v, a) : v
    if (v.phase !== 'draw' || seat === v.turn || v.found.includes(seat)) return v
    return { ...v, ply: v.ply + 1, close: null, said: [...v.said, { seat, word: a.word }].slice(-MAX_SAID) }
  },
}
