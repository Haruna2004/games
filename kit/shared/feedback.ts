// Notes from players: shared by the box (kit/ui/feedback.ts) and the Worker (server/feedback.ts).
import { GAME_IDS, type GameId } from './games'

export const FEEDBACK_KINDS = ['game', 'idea', 'problem'] as const
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number]
export const FEEDBACK_MAX = 500 // characters

export interface Feedback {
  kind: FeedbackKind
  text: string
  from: GameId | null // the page it was sent from; null = the front page
}

/** Tidies spaces and drops control characters, keeping line breaks. */
export const cleanFeedback = (s: string) =>
  s
    .replace(/\r\n?/g, '\n')
    .replace(/[^\P{C}\n]/gu, '')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()

/** Strictly validates a note from the wire. */
export function parseFeedback(o: unknown): Feedback | null {
  if (typeof o !== 'object' || o === null) return null
  const { kind, text, from } = o as Record<string, unknown>
  if (!FEEDBACK_KINDS.includes(kind as FeedbackKind) || typeof text !== 'string' || text.length > FEEDBACK_MAX * 2) return null
  const clean = cleanFeedback(text)
  if (clean.length < 2 || clean.length > FEEDBACK_MAX) return null
  if (from !== null && !GAME_IDS.includes(from as GameId)) return null
  return { kind: kind as FeedbackKind, text: clean, from: from as GameId | null }
}
