import type { Level } from '../bot/search'

export const LEVELS: Level[] = ['easy', 'medium', 'hard']

export const LEVEL_INFO: Record<Level, { label: string; emoji: string; blurb: string }> = {
  easy: { label: 'Easy', emoji: '🌱', blurb: 'Relaxed. Misses the odd card.' },
  medium: { label: 'Medium', emoji: '🌿', blurb: 'Plays it sensible.' },
  hard: { label: 'Hard', emoji: '🌳', blurb: 'Counts cards. Holds grudges.' },
}
