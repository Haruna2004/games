// Taking your things to another device: name, look, phrases, groups, scores and pictures half done, behind a code that works once.
import { GAME_IDS } from './games'

export const HANDOFF_MINUTES = 10
export const HANDOFF_KEYS = ['games:profile', 'games:groups', 'games:last', ...GAME_IDS.flatMap((g) => [`${g}:settings`, `${g}:kept`])]
const MAX_VALUE = 8000 // characters, each

/** What one browser keeps, as it keeps it: names to JSON text. */
export type Handoff = Record<string, string>

/** Only our own things, only sensible sizes, and nothing without the profile that makes you you. */
export function parseHandoff(raw: unknown): Handoff | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null
  const all = Object.entries(raw)
  if (!all.every(([k, v]) => HANDOFF_KEYS.includes(k) && typeof v === 'string' && v.length <= MAX_VALUE)) return null
  try {
    const p = JSON.parse((raw as Handoff)['games:profile'])
    if (typeof p?.clientId !== 'string' || !p.clientId || typeof p.name !== 'string') return null
  } catch {
    return null
  }
  return Object.fromEntries(all) as Handoff
}
