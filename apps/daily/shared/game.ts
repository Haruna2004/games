// Daily word: five letters, six tries, the same word for everyone that day.
import type { Rules, TableState, TableView } from '../../../kit/shared/table'
import { ANSWERS } from './words'

export const LENGTH = 5
export const TRIES = 6
const FIRST_DAY = Date.UTC(2026, 11, 28) / 864e5 // word number 1

export type Mark = 'right' | 'near' | 'miss'
export type Action = { t: 'guess'; word: string }
export interface State extends TableState {
  day: number
  word: string
  guesses: string[]
}
export type View = State & TableView

/** The day by the player's own clock, counted from 1. */
export const today = (now = new Date()) => Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 864e5 - FIRST_DAY + 1
export const wordFor = (day: number) => ANSWERS[(((day - 1) % ANSWERS.length) + ANSWERS.length) % ANSWERS.length].toUpperCase()
export const newDay = (day = today()): State => ({ active: [true], starter: 0, turn: 0, ply: 0, result: null, day, word: wordFor(day), guesses: [] })

/** A letter is only marked as many times as the word has it: right places first. */
export function marks(word: string, guess: string): Mark[] {
  const left = [...word].filter((l, i) => guess[i] !== l)
  return [...guess].map((l, i) => {
    if (word[i] === l) return 'right'
    const at = left.indexOf(l)
    if (at < 0) return 'miss'
    left.splice(at, 1)
    return 'near'
  })
}

/** The best that's known about each letter, for the keyboard. */
export function letters(s: Pick<State, 'word' | 'guesses'>): Record<string, Mark> {
  const known: Record<string, Mark> = {}
  const rank = { miss: 0, near: 1, right: 2 }
  for (const g of s.guesses) marks(s.word, g).forEach((m, i) => (rank[m] >= rank[known[g[i]] ?? 'miss'] ? (known[g[i]] = m) : null))
  return known
}

export const solved = (s: Pick<State, 'word' | 'guesses'>) => s.guesses.at(-1) === s.word

const isGuess = (w: unknown): w is string => typeof w === 'string' && /^[A-Z]{5}$/.test(w)

/** What was kept on this device, if it's still today's. */
export function resume(o: unknown): State | null {
  const s = o as State | null
  if (typeof s !== 'object' || !s || s.day !== today() || !Array.isArray(s.guesses) || !s.guesses.every(isGuess) || s.guesses.length > TRIES) return null
  return s.guesses.reduce((g, word) => rules.apply(g, 0, { t: 'guess', word }), newDay(s.day))
}

/** To paste to friends: how it went, without giving the word away. */
export function shareable(s: Pick<State, 'day' | 'word' | 'guesses'>, link: string) {
  const squares = { right: '🟩', near: '🟨', miss: '⬜' }
  return `Daily Word ${s.day}, ${solved(s) ? s.guesses.length : 'X'}/${TRIES}\n\n${s.guesses.map((g) => marks(s.word, g).map((m) => squares[m]).join('')).join('\n')}\n\n${link}`
}

export const rules: Rules<State, Action, View> = {
  seats: 1,
  turnMs: 0,
  strikes: 0,
  newGame: () => newDay(),
  parse: (o) => (isGuess((o as Action | null)?.word) ? { t: 'guess', word: (o as Action).word } : null),
  legal: (s, _, a) => !s.result && isGuess(a.word),
  apply(s, _, a) {
    const next: State = { ...s, ply: s.ply + 1, guesses: [...s.guesses, a.word] }
    if (a.word === s.word) return { ...next, result: { winner: 0, reason: 'solved' } }
    return next.guesses.length === TRIES ? { ...next, result: { winner: null, reason: 'missed' } } : next
  },
  timeout: (s) => s,
  dropOut: (s) => s,
  view: (s, seat) => ({ ...s, seat }),
}
