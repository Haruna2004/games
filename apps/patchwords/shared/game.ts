// Patchwords: a crossword game with letter patches on a 15 x 15 cloth.
// Plays are checked against the dictionary before they land, so there are no challenges.
import { nextSeat, seatsOf, type Rand, type Result, type Rules, type Seat, type TableState } from '../../../kit/shared/table'
import { isWord, type Words } from './words'

export const N = 15
export const CELLS = N * N
export const CENTRE = 112
export const RACK = 7
export const BONUS = 50 // all seven at once
export const BLANK = '?'

/** letter: [points, how many in the bag] */
export const LETTERS: Record<string, readonly [number, number]> = {
  A: [1, 9], B: [3, 2], C: [3, 2], D: [2, 4], E: [1, 12], F: [4, 2], G: [2, 3], H: [4, 2], I: [1, 9], J: [8, 1], K: [5, 1], L: [1, 4], M: [3, 2],
  N: [1, 6], O: [1, 8], P: [3, 2], Q: [10, 1], R: [1, 6], S: [1, 4], T: [1, 6], U: [1, 4], V: [4, 2], W: [4, 2], X: [8, 1], Y: [4, 2], Z: [10, 1],
  [BLANK]: [0, 2],
}

export type Square = '' | 'dl' | 'tl' | 'dw' | 'tw'
/** One quarter of the cloth, mirrored both ways. */
const QUARTER = ['T..d...T', '.D...t..', '..D...d.', 'd..D...d', '....D...', '.t...t..', '..d...d.', 'T..d...D']
const KIND: Record<string, Square> = { '.': '', d: 'dl', t: 'tl', D: 'dw', T: 'tw' }
export const SQUARES: Square[] = Array.from({ length: CELLS }, (_, i) => {
  const fold = (v: number) => (v > 7 ? 14 - v : v)
  return KIND[QUARTER[fold(Math.floor(i / N))][fold(i % N)]]
})

export interface Tile {
  l: string // A-Z
  blank?: true // worth nothing
}
export interface Placed extends Tile {
  i: number // square
}

export type Action =
  | { t: 'place'; tiles: Placed[] }
  | { t: 'swap'; letters: string[] }
  | { t: 'pass' }

export type Event =
  | { k: 'place'; seat: Seat; at: number[]; words: string[]; score: number }
  | { k: 'swap'; seat: Seat; n: number }
  | { k: 'pass'; seat: Seat; slow?: true }
  | { k: 'out'; seat: Seat }

interface Common extends TableState {
  board: (Tile | null)[]
  scores: number[]
  idle: number // turns in a row that scored nothing
  events: Event[]
  final: number[] | null // points gained or lost for leftover letters, once it's over
}
export interface State extends Common {
  racks: string[][]
  bag: string[]
}
export interface View extends Common {
  seat: Seat | null
  rack: string[]
  counts: number[] // letters each player holds
  bag: number
}

let words: Words | null = null
/** Both the screen and the room load the list before a game starts. */
export const setWords = (w: Words) => (words = w)
export const hasWords = () => words !== null
export const known = (w: string) => words !== null && isWord(words, w)

export const points = (t: Tile) => (t.blank ? 0 : LETTERS[t.l][0])
export const empty = (board: (Tile | null)[]) => board.every((c) => !c)

export interface Play {
  words: string[]
  score: number
  main: number[] // squares of the main word
}

/** What laying these letters down would make, or why it can't be done. Doesn't check spelling. */
export function read(board: (Tile | null)[], tiles: Placed[]): Play | string {
  if (!tiles.length) return 'Place some letters first'
  const laid = new Map(tiles.map((t) => [t.i, t]))
  if (laid.size !== tiles.length || tiles.some((t) => board[t.i])) return 'That square is taken'
  const row = tiles.every((t) => Math.floor(t.i / N) === Math.floor(tiles[0].i / N))
  const col = tiles.every((t) => t.i % N === tiles[0].i % N)
  if (!row && !col) return 'Keep the letters in one line'
  const at = (i: number) => laid.get(i) ?? board[i]
  const run = (i: number, step: 1 | 15): number[] => {
    const inside = (a: number, b: number) => b >= 0 && b < CELLS && (step === N || Math.floor(a / N) === Math.floor(b / N))
    let s = i
    while (inside(s, s - step) && at(s - step)) s -= step
    const out = [s]
    while (inside(s, s + step) && at(s + step)) out.push((s += step))
    return out
  }
  const across = tiles.length > 1 ? row : run(tiles[0].i, 1).length > 1 || run(tiles[0].i, N).length === 1
  const main = run(tiles[0].i, across ? 1 : N)
  if (tiles.some((t) => !main.includes(t.i))) return 'No gaps between the letters'
  if (empty(board)) {
    if (!laid.has(CENTRE)) return 'Start on the centre square'
    if (tiles.length < 2) return 'Words need two letters'
  }
  const lines = [main, ...tiles.map((t) => run(t.i, across ? N : 1))].filter((l) => l.length > 1)
  if (!empty(board) && !lines.some((l) => l.some((i) => !laid.has(i)))) return 'Join onto a word on the board'
  let score = tiles.length === RACK ? BONUS : 0
  for (const line of lines) {
    let sum = 0
    let times = 1
    for (const i of line) {
      const sq = laid.has(i) ? SQUARES[i] : ''
      sum += points(at(i)!) * (sq === 'dl' ? 2 : sq === 'tl' ? 3 : 1)
      times *= sq === 'dw' ? 2 : sq === 'tw' ? 3 : 1
    }
    score += sum * times
  }
  return { words: lines.map((l) => l.map((i) => at(i)!.l).join('')), score, main }
}

/** Takes letters off a rack; null if they aren't all there. */
export function takeFrom(rack: string[], letters: string[]): string[] | null {
  const left = rack.slice()
  for (const l of letters) {
    const i = left.indexOf(l)
    if (i < 0) return null
    left.splice(i, 1)
  }
  return left
}
export const rackLetter = (t: Tile) => (t.blank ? BLANK : t.l)

export function shuffle<T>(a: T[], rand: Rand): T[] {
  const out = a.slice()
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

const weight = (rack: string[]) => rack.reduce((n, l) => n + LETTERS[l][0], 0)

/** Leftover letters count against you; whoever went out collects them. */
function finish(s: State): State {
  const out = s.racks.findIndex((r, i) => s.active[i] && !r.length)
  const final = s.racks.map((r, i) => (s.active[i] ? -weight(r) : 0))
  if (out >= 0) final[out] = -final.reduce((a, b) => a + b, 0)
  const scores = s.scores.map((v, i) => v + final[i])
  const seats = seatsOf(s.active)
  const top = Math.max(...seats.map((i) => scores[i]))
  const best = seats.filter((i) => scores[i] === top)
  const result: Result = { winner: best.length === 1 ? best[0] : null, reason: best.length > 1 ? 'draw' : out >= 0 ? 'empty' : 'count' }
  return { ...s, scores, final, result }
}

function next(s: State, scored: boolean): State {
  const idle = scored ? 0 : s.idle + 1
  const t: State = { ...s, idle, ply: s.ply + 1, turn: nextSeat(s.active, s.turn) }
  return !s.racks[s.turn].length || idle >= 2 * seatsOf(s.active).length ? finish(t) : t
}

const isLetter = (v: unknown): v is string => typeof v === 'string' && /^[A-Z]$/.test(v)

export const rules: Rules<State, Action, View> = {
  seats: 4,
  turnMs: 150_000,
  strikes: 2,

  newGame(active, starter, rand = Math.random) {
    const bag = shuffle(Object.entries(LETTERS).flatMap(([l, [, n]]) => Array<string>(n).fill(l)), rand)
    const racks = active.map((on) => (on ? bag.splice(0, RACK) : []))
    return { active, starter, turn: starter, ply: 0, result: null, board: Array(CELLS).fill(null), scores: active.map(() => 0), idle: 0, events: [], final: null, racks, bag }
  },

  parse(o) {
    const a = o as { t?: unknown; tiles?: unknown; letters?: unknown } | null
    if (typeof a !== 'object' || !a) return null
    if (a.t === 'pass') return { t: 'pass' }
    if (a.t === 'swap') {
      const { letters: l } = a
      return Array.isArray(l) && l.length >= 1 && l.length <= RACK && l.every((v) => v === BLANK || isLetter(v)) ? { t: 'swap', letters: l } : null
    }
    if (a.t !== 'place' || !Array.isArray(a.tiles) || !a.tiles.length || a.tiles.length > RACK) return null
    const tiles: Placed[] = []
    for (const t of a.tiles as (Partial<Placed> | null)[]) {
      if (!t || !isLetter(t.l) || !Number.isInteger(t.i) || t.i! < 0 || t.i! >= CELLS) return null
      tiles.push(t.blank ? { i: t.i!, l: t.l, blank: true } : { i: t.i!, l: t.l })
    }
    return { t: 'place', tiles }
  },

  legal(s, seat, a) {
    if (s.result || s.turn !== seat || !s.active[seat]) return false
    if (a.t === 'pass') return true
    if (a.t === 'swap') return s.bag.length >= RACK && takeFrom(s.racks[seat], a.letters) !== null
    if (!takeFrom(s.racks[seat], a.tiles.map(rackLetter))) return false
    const play = read(s.board, a.tiles)
    return typeof play !== 'string' && play.words.every(known)
  },

  apply(s, seat, a, rand = Math.random) {
    if (a.t === 'pass') return next({ ...s, events: [{ k: 'pass', seat }] }, false)
    const racks = s.racks.slice()
    if (a.t === 'swap') {
      const bag = s.bag.slice()
      racks[seat] = [...takeFrom(racks[seat], a.letters)!, ...bag.splice(0, a.letters.length)]
      return next({ ...s, racks, bag: shuffle([...bag, ...a.letters], rand), events: [{ k: 'swap', seat, n: a.letters.length }] }, false)
    }
    const play = read(s.board, a.tiles) as Play
    const board = s.board.slice()
    for (const { i, ...tile } of a.tiles) board[i] = tile
    const bag = s.bag.slice()
    racks[seat] = [...takeFrom(racks[seat], a.tiles.map(rackLetter))!, ...bag.splice(0, a.tiles.length)]
    const scores = s.scores.map((v, i) => (i === seat ? v + play.score : v))
    return next({ ...s, board, bag, racks, scores, events: [{ k: 'place', seat, at: a.tiles.map((t) => t.i), words: play.words, score: play.score }] }, play.score > 0)
  },

  timeout: (s) => next({ ...s, events: [{ k: 'pass', seat: s.turn, slow: true }] }, false),

  dropOut(s, seat, why) {
    const active = s.active.map((on, i) => on && i !== seat)
    const left = seatsOf(active)
    const t: State = {
      ...s, active, ply: s.ply + 1, events: [{ k: 'out', seat }],
      racks: s.racks.map((r, i) => (i === seat ? [] : r)),
      bag: shuffle([...s.bag, ...s.racks[seat]], Math.random),
    }
    if (left.length < 2) return { ...t, result: { winner: left[0] ?? null, reason: why } }
    return s.turn === seat ? { ...t, turn: nextSeat(active, seat) } : t
  },

  view: ({ racks, bag, ...s }, seat) => ({ ...s, seat, rack: seat === null ? [] : racks[seat], counts: racks.map((r) => r.length), bag: bag.length }),
}
