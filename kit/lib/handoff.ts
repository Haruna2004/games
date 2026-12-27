// The browser's side of moving to another device (server/handoff.ts).
import { HANDOFF_KEYS, parseHandoff } from '../shared/handoff'
import { normalizeCode } from '../shared/rooms'

export const handoffLink = (code: string) => `${location.origin}/#move=${code}` // after the #, so it's never sent to a server or logged

export function linkedHandoff(): string | null {
  const code = /^#move=(\w+)$/.exec(location.hash)?.[1]
  return code ? normalizeCode(code) : null
}

/** Puts this browser's things behind a new code. */
export async function offerHandoff(): Promise<string> {
  const things = Object.fromEntries(HANDOFF_KEYS.flatMap((k) => {
    const v = localStorage.getItem(k)
    return v === null ? [] : [[k, v]]
  }))
  const r = await fetch('/api/handoff', { method: 'POST', body: JSON.stringify(things) })
  if (!r.ok) throw new Error(String(r.status))
  return ((await r.json()) as { code: string }).code
}

/** Swaps this browser's things for the ones behind the code. False if the code is used up, old or wrong. The page must reload after. */
export async function takeHandoff(code: string): Promise<boolean> {
  const r = await fetch(`/api/handoff/${code}`, { method: 'POST' })
  if (r.status === 404) return false
  if (!r.ok) throw new Error(String(r.status))
  const things = parseHandoff(await r.json())
  if (!things) return false
  for (const k of HANDOFF_KEYS) {
    if (k in things) localStorage.setItem(k, things[k])
    else localStorage.removeItem(k)
  }
  return true
}
