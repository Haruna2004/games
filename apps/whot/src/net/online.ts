import { PartySocket } from 'partysocket'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Action, Seat, View } from '../../shared/game'
import type { ReportReason } from '@kit/shared/chat'
import type { HoldSay } from '@kit/shared/hold'
import { voiceSeat } from '@kit/shared/voice'
import { PARTY, type ClientMsg, type RoomState, type ServerMsg } from '../../shared/protocol'

export type Link = 'connecting' | 'open' | 'closed' | 'offline'

export interface OnlineRoom {
  link: Link
  room: RoomState | null
  view: View | null // your side of the table; null before the first deal
  you: Seat | null // null while watching
  watch?: number // your number in the line
  error: string | null
  clockSkew: number // server now - local now, for the turn timer
  lastReaction: { from: number; text: string; at: number } | null
  lastVoice: { from: number; clip: Uint8Array; at: number } | null
  start: () => void
  act: (a: Action) => void
  react: (text: string) => void
  report: (seat: number, name: string, why: ReportReason) => void
  sendVoice: (clip: Uint8Array<ArrayBuffer>) => void
  rematch: () => void
  rename: (name: string) => void
  leave: () => void
  hold: (say: HoldSay) => void
}

/** Connects to an online room while `code` is set. */
export function useOnlineRoom(code: string | null, name: string, clientId: string): OnlineRoom {
  const [link, setLink] = useState<Link>('closed')
  const [room, setRoom] = useState<RoomState | null>(null)
  const [view, setView] = useState<View | null>(null)
  const [you, setYou] = useState<Seat | null>(null)
  const [watch, setWatch] = useState<number>()
  const [error, setError] = useState<string | null>(null)
  const [clockSkew, setSkew] = useState(0)
  const [lastReaction, setReaction] = useState<OnlineRoom['lastReaction']>(null)
  const [lastVoice, setVoice] = useState<{ from: number; clip: Uint8Array; at: number } | null>(null)
  const sock = useRef<PartySocket | null>(null)
  const nameRef = useRef(name)
  nameRef.current = name

  useEffect(() => {
    if (!code) return
    setRoom(null)
    setView(null)
    setYou(null)
    setError(null)
    setLink(navigator.onLine ? 'connecting' : 'offline')
    const s = new PartySocket({ host: location.host, party: PARTY, room: code })
    s.binaryType = 'arraybuffer'
    sock.current = s
    const send = (m: ClientMsg) => s.send(JSON.stringify(m))

    s.addEventListener('open', () => {
      setLink('open')
      send({ t: 'hello', clientId, name: nameRef.current })
    })
    s.addEventListener('close', () => setLink(navigator.onLine ? 'connecting' : 'offline'))
    s.addEventListener('message', (e: MessageEvent) => {
      if (typeof e.data !== 'string') {
        const clip = new Uint8Array(e.data as ArrayBuffer)
        const from = voiceSeat(clip)
        if (from !== null) setVoice({ from, clip, at: Date.now() })
        return
      }
      let m: ServerMsg
      try {
        m = JSON.parse(e.data)
      } catch {
        return
      }
      if (m.t === 'state') {
        setRoom(m.room)
        setView(m.view)
        setYou(m.you)
        setWatch(m.watch)
        setSkew(m.now - Date.now())
      } else if (m.t === 'react') {
        setReaction({ from: m.from, text: m.text, at: Date.now() })
      } else if (m.t === 'error') {
        setError(m.message)
        if (m.code === 'full') s.close()
      }
    })
    const offline = () => setLink('offline')
    window.addEventListener('offline', offline)
    return () => {
      window.removeEventListener('offline', offline)
      s.close()
      sock.current = null
      setLink('closed')
    }
  }, [code, clientId])

  const send = useCallback((m: ClientMsg) => sock.current?.send(JSON.stringify(m)), [])

  return {
    link,
    room,
    view,
    you,
    watch,
    error,
    clockSkew,
    lastReaction,
    lastVoice,
    start: () => send({ t: 'start' }),
    act: (a) => view && send({ ...a, ply: view.ply }),
    react: (text) => send({ t: 'react', text }),
    report: (seat, name, why) => send({ t: 'report', seat, name, why }),
    sendVoice: (clip) => sock.current?.send(clip),
    rematch: () => send({ t: 'rematch' }),
    rename: (n) => send({ t: 'rename', name: n }),
    leave: () => send({ t: 'leave' }),
    hold: (say) => send({ t: 'hold', say }),
  }
}

export const roomLink = (code: string) => `${location.origin}/whot/?room=${code}`

export function readRoomFromUrl(): string | null {
  return new URLSearchParams(location.search).get('room')
}
