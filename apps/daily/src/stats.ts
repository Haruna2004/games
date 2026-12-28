import { kept } from '@kit/lib/kept'
import { TRIES, solved, type State } from '../shared/game'

export const stats = kept('daily', { played: 0, streak: 0, best: 0, last: 0, counts: Array(TRIES).fill(0) as number[] })

/** Once a day, when it ends. */
export function record(s: Pick<State, 'day' | 'word' | 'guesses'>) {
  const now = stats.get()
  if (now.last >= s.day) return
  const won = solved(s)
  const streak = won ? (now.last === s.day - 1 ? now.streak : 0) + 1 : 0
  stats.set({ played: now.played + 1, streak, best: Math.max(now.best, streak), last: s.day, counts: now.counts.map((n, i) => n + (won && i === s.guesses.length - 1 ? 1 : 0)) })
}

/** Days in a row, still alive if yesterday's was found. */
export const streakOn = (day: number) => (stats.get().last >= day - 1 ? stats.get().streak : 0)
