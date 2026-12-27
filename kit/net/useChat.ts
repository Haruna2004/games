// Quick messages on the player's side: sending, hearing, and not hearing someone they've reported.
import { useEffect, useRef, useState } from 'react'
import { track } from '../lib/analytics'
import { playSound } from '../lib/sound'
import type { ReportReason } from '../shared/chat'

const COOLDOWN_MS = 1500

interface Room {
  lastReaction: { from: number; text: string; at: number } | null
  react: (text: string) => void
  report: (seat: number, name: string, why: ReportReason) => void
}
export interface Person {
  seat: number
  name: string
}
const same = (a: Person, b: Person) => a.seat === b.seat && a.name === b.name

export function useChat(room: Room, code: string | null, you: number | null, nameOf: (seat: number) => string, onHear: (seat: number, text: string) => void) {
  const lastSent = useRef(0)
  const [cooling, setCooling] = useState(false)
  const [heard, setHeard] = useState<Person[]>([]) // kept after they leave, so they can still be reported
  const muted = useRef<Person[]>([])

  useEffect(() => {
    setHeard([])
    muted.current = []
  }, [code])

  useEffect(() => {
    const r = room.lastReaction
    if (!r) return
    const by = { seat: r.from, name: nameOf(r.from) }
    if (muted.current.some((p) => same(p, by))) return
    if (r.from !== you) setHeard((list) => (list.some((p) => same(p, by)) ? list : [...list, by]))
    onHear(r.from, r.text)
    playSound('react')
  }, [room.lastReaction])

  return {
    cooling,
    /** Everyone who can be reported: those here now, and those who said something. */
    people: (here: Person[]) => [...here, ...heard.filter((p) => !here.some((q) => same(p, q)))],
    send(text: string) {
      const now = Date.now()
      if (now - lastSent.current < COOLDOWN_MS) return false
      lastSent.current = now
      room.react(text)
      track('reaction')
      setCooling(true)
      setTimeout(() => setCooling(false), COOLDOWN_MS)
      return true
    },
    report(p: Person, why: ReportReason) {
      muted.current.push(p)
      room.report(p.seat, p.name, why)
    },
  }
}
