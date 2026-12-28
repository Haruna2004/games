// Small things a game keeps in this browser: how far you got, your best. They move along to another device (shared/handoff.ts).
import type { GameId } from '../shared/games'

export function kept<T extends object>(game: GameId, start: T) {
  const key = `${game}:kept`
  let now = start
  try {
    now = { ...start, ...JSON.parse(localStorage.getItem(key) || '{}') }
  } catch {
    // storage blocked, or not ours: start fresh
  }
  return {
    get: () => now,
    set(patch: Partial<T>) {
      now = { ...now, ...patch }
      try {
        localStorage.setItem(key, JSON.stringify(now))
      } catch {
        // storage full or blocked: kept for this visit only
      }
    },
  }
}
