// The player: one name, look and sound for every game. Lives in this browser only.
// No framework here, so the hub and Fabricman can use it too.
import type { Quick } from '../shared/chat'
import { randomName } from '../shared/names'

export type ThemePref = 'light' | 'dark' | 'system'

export interface Profile {
  name: string
  clientId: string // private: it's what gives you your seat back after a reconnect
  theme: ThemePref
  sound: boolean
  haptics: boolean
  quick: Quick | null // their own phrases and emojis; null = each game's
}

const KEY = 'games:profile' // index.html files read the theme from here before first paint

function load(): Profile {
  const defaults: Profile = {
    name: randomName(),
    clientId: crypto.randomUUID?.() ?? Math.random().toString(36).slice(2),
    theme: 'system',
    sound: true,
    haptics: true,
    quick: null,
  }
  try {
    return { ...defaults, ...JSON.parse(localStorage.getItem(KEY) || '{}') }
  } catch {
    return defaults // private mode or corrupt data
  }
}

let current = load()
const listeners = new Set<() => void>()

function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(current))
  } catch {
    // storage full / blocked: still works for this visit
  }
}
persist() // keep the generated name + clientId from the first visit

export const getProfile = () => current

export function updateProfile(patch: Partial<Profile>) {
  current = { ...current, ...patch }
  persist()
  listeners.forEach((l) => l())
}

export function onProfile(l: () => void) {
  listeners.add(l)
  return () => void listeners.delete(l)
}

export const PROFILE_KEYS = ['name', 'clientId', 'theme', 'sound', 'haptics'] as const satisfies (keyof Profile)[]
