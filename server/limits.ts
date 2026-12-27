// Pure abuse limits and shared validation helpers for the rooms.
import { cleanPhrase, isReason, type ReportReason } from '../kit/shared/chat'
import type { LobbyClientMsg } from '../kit/shared/rooms'

export const MAX_MSG_BYTES = 1024
export const MAX_STRING = 64 // name / clientId, before cleaning
export const MAX_LOBBY_MSG_BYTES = 256
export const MAX_LOBBY_CONNECTIONS = 2000

export const BUCKET_BURST = 10
export const BUCKET_REFILL_PER_S = 4
export const ABUSE_WINDOW_MS = 10_000
export const ABUSE_MAX_MSGS = 60
export const TYPE_COOLDOWN_MS: Partial<Record<string, number>> = { react: 1200, report: 5000, voice: 3000, rename: 2000, title: 1000, remove: 1000, pick: 1500 }

export interface Limiter {
  tokens: number
  refilledAt: number
  windowStart: number
  windowCount: number
  lastByType: Partial<Record<string, number>>
}

export type Verdict = 'ok' | 'drop' | 'abuse'

export function createLimiter(now: number): Limiter {
  return { tokens: BUCKET_BURST, refilledAt: now, windowStart: now, windowCount: 0, lastByType: {} }
}

// Call once per incoming message. 'drop' = ignore silently, 'abuse' = disconnect.
export function check(l: Limiter, type: string, now: number): Verdict {
  if (now - l.windowStart >= ABUSE_WINDOW_MS) {
    l.windowStart = now
    l.windowCount = 0
  }
  if (++l.windowCount > ABUSE_MAX_MSGS) return 'abuse'

  l.tokens = Math.min(BUCKET_BURST, l.tokens + ((now - l.refilledAt) / 1000) * BUCKET_REFILL_PER_S)
  l.refilledAt = now

  const cooldown = TYPE_COOLDOWN_MS[type]
  const last = l.lastByType[type]
  if (cooldown && last !== undefined && now - last < cooldown) return 'drop'
  if (l.tokens < 1) return 'drop'
  l.tokens -= 1
  if (cooldown) l.lastByType[type] = now
  return 'ok'
}

export function byteSize(raw: string | ArrayBuffer | ArrayBufferView): number {
  if (typeof raw === 'string') {
    // Each UTF-16 unit is at most 3 UTF-8 bytes; avoid encoding huge strings.
    return raw.length > MAX_MSG_BYTES ? raw.length : new TextEncoder().encode(raw).length
  }
  return raw.byteLength
}

export const isInt = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max

export const isStr = (v: unknown, min: number): v is string =>
  typeof v === 'string' && v.length >= min && v.length <= MAX_STRING

/** Decodes a JSON object message, or null. */
export function parseObject(text: string): Record<string, unknown> | null {
  try {
    const m: unknown = JSON.parse(text)
    return typeof m === 'object' && m !== null && !Array.isArray(m) ? (m as Record<string, unknown>) : null
  } catch {
    return null
  }
}

// Quick messages and reports, the same in every room.
export function parseReact(o: Record<string, unknown>): { t: 'react'; text: string } | null {
  const text = isStr(o.text, 1) ? cleanPhrase(o.text) : ''
  return text ? { t: 'react', text } : null
}
export function parseReport(o: Record<string, unknown>): { t: 'report'; seat: number; name: string; why: ReportReason } | null {
  return isInt(o.seat, 0, 7) && isStr(o.name, 1) && isReason(o.why) ? { t: 'report', seat: o.seat, name: o.name, why: o.why } : null
}

// Lobby messages (server/lobby.ts).
export function parseLobbyMsg(text: string): LobbyClientMsg | null {
  const o = parseObject(text)
  if (!o) return null
  if (o.t === 'seek') return isStr(o.clientId, 1) ? { t: 'seek', clientId: o.clientId } : null
  if (o.t === 'cancel') return { t: 'cancel' }
  return null
}
