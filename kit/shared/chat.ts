// Quick messages in online games: short phrases and emojis, which players can make their own.
export const PHRASE_MAX = 24 // characters
export const TEXT_MAX = 80 // a typed message: it has to be read while it's up
export const PHRASE_SLOTS = 8
export const EMOJI_SLOTS = 10

export interface Quick {
  phrases: string[]
  emojis: string[]
}

export const REPORT_REASONS = { words: 'Rude messages', name: 'Offensive name', spoiling: 'Spoiling the game' } as const
export type ReportReason = keyof typeof REPORT_REASONS
export const isReason = (v: unknown): v is ReportReason => typeof v === 'string' && Object.hasOwn(REPORT_REASONS, v)

const PART = '\\p{Extended_Pictographic}(?:\\uFE0F|\\p{Emoji_Modifier})?'
const EMOJI = `(?:\\p{RI}{2}|${PART}(?:\\u200D${PART})*)`
const FIRST = new RegExp(EMOJI, 'u')
const ONLY = new RegExp(`^${EMOJI}$`, 'u')

/** The first emoji in what someone typed, or ''. */
export const firstEmoji = (s: string) => FIRST.exec(s)?.[0] ?? ''
/** Exactly one emoji: shown big. */
export const isEmoji = (s: string) => ONLY.test(s)

/** One short line of real text, or ''. Nothing invisible, and no towers of accents. */
export function cleanPhrase(raw: string, max = PHRASE_MAX): string {
  const s = raw
    .replace(/\s+/gu, ' ')
    .replace(/[^\P{C}\u200D]/gu, '') // control, zero-width and text-direction characters; emojis need the joiner
    .replace(/(\p{M}{2})\p{M}+/gu, '$1')
    .trim()
  const cut = [...s].slice(0, max).join('').trim()
  return /[\p{L}\p{N}\p{P}\p{S}]/u.test(cut) ? cut : ''
}

const unique = (list: string[], max: number) => [...new Set(list.filter(Boolean))].slice(0, max)
export const cleanQuick = (q: Quick): Quick => ({
  phrases: unique(q.phrases.map((s) => cleanPhrase(s)), PHRASE_SLOTS),
  emojis: unique(q.emojis.map(firstEmoji), EMOJI_SLOTS),
})

export const OWN_MS = 2200 // your own: you know what it says
/** How long a message stays up: longer ones take longer to read. */
export const readMs = (text: string, base = 2200) => base + Math.max(0, [...text].length - PHRASE_MAX) * 65

/** What a game offers until a player makes their own set. */
export const quickOf = (list: readonly string[]): Quick => ({ phrases: list.filter((s) => !isEmoji(s)), emojis: list.filter(isEmoji) })
