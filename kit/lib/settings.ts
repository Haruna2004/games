// Per-game settings and stats on top of the shared profile. Games see one flat object;
// profile fields are saved once for every game, the rest under the game's own key.
import { useSyncExternalStore } from 'react'
import { PROFILE_KEYS, getProfile, onProfile, updateProfile, type Profile } from './profile'

export type { ThemePref } from './profile'
export type Mode = 'bot' | 'local' | 'online'
export type Level = 'easy' | 'medium' | 'hard'

export interface Record3 {
  wins: number
  losses: number
  draws: number
}

interface Common {
  mode: Mode
  level: Level
  stats: {
    bot: Record<Level, Record3>
    online: Record3
    streak: number
    best: number
  }
}

export type GameSettings<Extra extends object = object> = Profile & Common & Extra
export type GameOutcome = 'win' | 'loss' | 'draw'

const empty = (): Record3 => ({ wins: 0, losses: 0, draws: 0 })

export function createSettings<Extra extends object>(key: string, extra: Extra) {
  type Own = Common & Extra
  type Settings = GameSettings<Extra>

  function load(): Own {
    const d: Own = {
      mode: 'bot',
      level: 'medium',
      stats: { bot: { easy: empty(), medium: empty(), hard: empty() }, online: empty(), streak: 0, best: 0 },
      ...extra,
    }
    try {
      const saved = JSON.parse(localStorage.getItem(key) || 'null')
      if (saved && typeof saved === 'object')
        return { ...d, ...saved, stats: { ...d.stats, ...saved.stats, bot: { ...d.stats.bot, ...saved.stats?.bot } } }
    } catch {
      // private mode or corrupt data: fall back to defaults
    }
    return d
  }

  let own = load()
  let merged: Settings = { ...getProfile(), ...own }
  const listeners = new Set<() => void>()
  const refresh = () => {
    merged = { ...getProfile(), ...own }
    listeners.forEach((l) => l())
  }
  onProfile(refresh)

  const getSettings = () => merged

  function updateSettings(patch: Partial<Settings> | ((s: Settings) => Partial<Settings>)) {
    const p = { ...(typeof patch === 'function' ? patch(merged) : patch) } as Record<string, unknown>
    const profile: Record<string, unknown> = {}
    for (const k of PROFILE_KEYS)
      if (k in p) {
        profile[k] = p[k]
        delete p[k]
      }
    own = { ...own, ...p }
    try {
      localStorage.setItem(key, JSON.stringify(own))
    } catch {
      // storage full / blocked: settings still work for this session
    }
    if (Object.keys(profile).length) updateProfile(profile) // refreshes us too
    else refresh()
  }

  const useSettings = (): Settings =>
    useSyncExternalStore(
      (l) => (listeners.add(l), () => void listeners.delete(l)),
      () => merged,
    )

  function recordResult(kind: 'bot' | 'online', outcome: GameOutcome, level: Level = own.level) {
    const stats = structuredClone(own.stats)
    const rec = kind === 'bot' ? stats.bot[level] : stats.online
    if (outcome === 'win') rec.wins++
    else if (outcome === 'loss') rec.losses++
    else rec.draws++
    stats.streak = outcome === 'win' ? stats.streak + 1 : outcome === 'loss' ? 0 : stats.streak
    stats.best = Math.max(stats.best, stats.streak)
    updateSettings({ stats } as Partial<Settings>)
  }

  return { getSettings, updateSettings, useSettings, recordResult }
}
