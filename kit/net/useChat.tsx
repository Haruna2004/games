// Quick messages and voice notes on the player's side: sending, hearing, and muting people.
import { useEffect, useRef, useState } from 'react'
import { track } from '../lib/analytics'
import { getProfile } from '../lib/profile'
import { playSound } from '../lib/sound'
import { playVoice } from '../lib/voice'
import type { ReportReason } from '../shared/chat'
import { WATCH_SEAT } from '../shared/watch'
import { voiceSeconds } from '../shared/voice'
import { VoiceBubble } from '../ui/VoiceBubble'

const COOLDOWN_MS = 1500
const VOICE_COOLDOWN_MS = 3500 // the room allows one every 3s
const UNPLAYED_MS = 25_000 // how long a note waits to be played
const PLAYED_MS = 4000

interface Room {
  lastReaction: { from: number; text: string; at: number } | null
  lastVoice: { from: number; clip: Uint8Array; at: number } | null
  react: (text: string) => void
  sendVoice: (clip: Uint8Array<ArrayBuffer>) => void
  report: (seat: number, name: string, why: ReportReason) => void
}
export interface Person {
  seat: number
  name: string
}
interface Note {
  id: number
  clip: Uint8Array
  gone: number // when its bubble goes away
}
const same = (a: Person, b: Person) => a.seat === b.seat && a.name === b.name

// Friends go from game to game in one room, and may sit elsewhere in the next, so mutes are kept by name.
const mutedKey = (code: string) => `games:muted:${code}`
function readMuted(code: string | null): string[] {
  try {
    return code ? (JSON.parse(sessionStorage.getItem(mutedKey(code)) ?? '[]') as string[]) : []
  } catch {
    return []
  }
}

/** `here` is everyone else in the room now. Matched strangers' voice notes wait for a tap; friends' play by themselves. */
export function useChat(room: Room, code: string | null, strangers: boolean, you: number | null, here: Person[], onHear: (seat: number, text: string) => void) {
  const lastSent = useRef(0)
  const [cooling, setCooling] = useState(false)
  const [heard, setHeard] = useState<Person[]>([]) // kept after they leave, so they can still be reported
  const [muted, setMuted] = useState<string[]>([])
  const [notes, setNotes] = useState<Record<number, Note>>({})
  const [playing, setPlaying] = useState<number | null>(null)
  const stop = useRef<(() => void) | null>(null)
  const turn = useRef(0) // which play is the latest
  const queue = useRef<[number, Note][]>([])

  const seated = useRef<Record<number, string>>({})
  const isMuted = (p: Person) => muted.includes(p.name)
  const setMute = (p: Person, on: boolean) => {
    const next = on ? [...new Set([...muted, p.name])] : muted.filter((n) => n !== p.name)
    setMuted(next)
    try {
      if (code) sessionStorage.setItem(mutedKey(code), JSON.stringify(next))
    } catch {
      // storage blocked: it lasts until the page closes
    }
    if (!on) return
    if (p.seat < WATCH_SEAT) onHear(p.seat, '') // takes down what they just said
    queue.current = queue.current.filter(([s]) => s !== p.seat)
    if (playing === p.seat) stop.current?.()
    setNotes((n) => Object.fromEntries(Object.entries(n).filter(([s]) => Number(s) !== p.seat)))
  }

  useEffect(() => {
    setHeard([])
    setNotes({})
    setMuted(readMuted(code))
    return () => {
      queue.current = []
      stop.current?.()
    }
  }, [code])

  // a new name doesn't get anyone out of being muted
  const names = here.map((p) => `${p.seat}:${p.name}`).join('\n')
  useEffect(() => {
    const before = seated.current
    seated.current = Object.fromEntries(here.map((p) => [p.seat, p.name]))
    for (const p of here) if (before[p.seat] && before[p.seat] !== p.name && muted.includes(before[p.seat])) setMute(p, true)
  }, [names])

  /** Who sent this, if we're listening to them. */
  const hearing = (seat: number): Person | null => {
    if (seat === you) return { seat, name: '' }
    const by = here.find((p) => p.seat === seat) ?? { seat, name: 'Someone' }
    if (isMuted(by)) return null
    setHeard((list) => (list.some((p) => same(p, by)) ? list : [...list, by]))
    return by
  }

  useEffect(() => {
    const r = room.lastReaction
    if (!r || !hearing(r.from)) return
    setNotes(({ [r.from]: _gone, ...rest }) => rest)
    onHear(r.from, r.text)
    playSound('react')
  }, [room.lastReaction])

  const play = (seat: number, note: Note) => {
    stop.current?.()
    const mine = ++turn.current
    setPlaying(seat)
    const keep = (ms: number) => setNotes((n) => (n[seat]?.id === note.id ? { ...n, [seat]: { ...note, gone: Date.now() + ms } } : n))
    keep(UNPLAYED_MS)
    stop.current = playVoice(note.clip, () => {
      keep(PLAYED_MS)
      if (turn.current !== mine) return // another one took over
      stop.current = null
      setPlaying(null)
      const next = queue.current.shift()
      if (next) play(...next)
    })
  }

  const show = (seat: number, clip: Uint8Array, ms: number): Note => {
    const note = { id: Date.now(), clip, gone: Date.now() + ms }
    setNotes((n) => ({ ...n, [seat]: note }))
    return note
  }

  useEffect(() => {
    const v = room.lastVoice
    if (!v || v.from === you || !hearing(v.from)) return
    const note = show(v.from, v.clip, UNPLAYED_MS)
    if (strangers || !getProfile().sound || document.hidden) return playSound('react')
    if (stop.current) queue.current.push([v.from, note]) // one voice at a time
    else play(v.from, note)
  }, [room.lastVoice])

  // bubbles leave when their time is up
  useEffect(() => {
    const next = Math.min(...Object.entries(notes).filter(([s]) => Number(s) !== playing).map(([, n]) => n.gone))
    if (!Number.isFinite(next)) return
    const t = setTimeout(() => setNotes((n) => Object.fromEntries(Object.entries(n).filter(([s, x]) => Number(s) === playing || x.gone > Date.now()))), Math.max(0, next - Date.now()) + 20)
    return () => clearTimeout(t)
  }, [notes, playing])

  const cool = (ms: number) => {
    lastSent.current = Date.now() + ms
    setCooling(true)
    setTimeout(() => setCooling(false), ms)
  }

  return {
    cooling,
    isMuted,
    setMute,
    /** Everyone who can be muted or reported: those here now, and those who said something. */
    people: [...here, ...heard.filter((p) => !here.some((q) => same(p, q)))],
    /** A voice note's bubble for this seat, if there is one. */
    noteOf(seat: number) {
      const n = notes[seat]
      if (!n) return null
      const on = playing === seat
      return <VoiceBubble key={n.id} seconds={voiceSeconds(n.clip.length)} playing={on} onTap={() => (on ? stop.current?.() : play(seat, n))} />
    },
    send(text: string) {
      if (Date.now() < lastSent.current) return false
      room.react(text)
      track('reaction')
      cool(COOLDOWN_MS)
      return true
    },
    sendVoice(clip: Uint8Array<ArrayBuffer>) {
      room.sendVoice(clip)
      track('voice_note')
      if (you !== null) show(you, clip, PLAYED_MS)
      cool(VOICE_COOLDOWN_MS)
    },
    report(p: Person, why: ReportReason) {
      setMute(p, true)
      room.report(p.seat, p.name, why)
    },
  }
}
