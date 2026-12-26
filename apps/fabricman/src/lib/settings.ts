// Fabricman's own settings + best scores; look and sound come from the shared profile. Storage can be blocked: everything falls back to defaults.
import { getProfile, updateProfile, type ThemePref } from '@kit/lib/profile'
import type { Difficulty } from '../game/levels'

export type { ThemePref }

interface Shared {
  sound: boolean
  haptics: boolean
  theme: ThemePref
}

interface Own {
  /** Tips already shown once. */
  tips: string[]
  difficulty: Difficulty
  bests: Record<Difficulty, number>
  /** Online rooms: points a caught player loses. */
  penalty: number
}

export type Settings = Shared & Own

const KEY = 'fabricman:settings'
const DEFAULTS: Own = {
  tips: [],
  difficulty: 'relaxed',
  bests: { relaxed: 0, classic: 0 },
  penalty: 500,
}

let current: Own = load()

function load(): Own {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}')
    const s: Own = { ...DEFAULTS, ...raw, bests: { ...DEFAULTS.bests, ...raw.bests } }
    // first release kept one best, set with the classic tuning
    if (typeof raw.best === 'number' && !raw.bests) s.bests.classic = raw.best
    return s
  } catch {
    return { ...DEFAULTS, bests: { ...DEFAULTS.bests } }
  }
}

export const settings = (): Settings => {
  const { sound, haptics, theme } = getProfile()
  return { ...current, sound, haptics, theme }
}

export function saveSettings(patch: Partial<Settings>) {
  const { sound, haptics, theme, ...own } = patch
  const shared = Object.fromEntries(Object.entries({ sound, haptics, theme }).filter(([, v]) => v !== undefined))
  if (Object.keys(shared).length) updateProfile(shared) // the same in every game
  current = { ...current, ...own }
  try {
    localStorage.setItem(KEY, JSON.stringify(current))
  } catch {
    // private mode or blocked storage: keep it in memory
  }
}

export const bestFor = (d: Difficulty) => current.bests[d]

export function saveBest(d: Difficulty, score: number) {
  if (score > current.bests[d]) saveSettings({ bests: { ...current.bests, [d]: score } })
}
