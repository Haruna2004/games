// The live connection to a table room (server/table/room.ts), for any game.
import { PartySocket } from 'partysocket'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReportReason } from '../shared/chat'
import { voiceSeat } from '../shared/voice'
import type { ClientMsg, RoomState, Seat, ServerMsg, TableView } from '../shared/table'

export interface TableRoom<A, V> {
  link: 'connecting' | 'open' | 'closed' | 'offline'
  room: RoomState | null
  view: V | null // your side of the table; null before the first game
  you: Seat | null
  error: string | null
  clockSkew: number // server now - local now, for the turn timer
  lastReaction: { from: Seat; text: string; at: number } | null
  lastVoice: { from: number; clip: Uint8Array; at: number } | null
  start: () => void
  act: (a: A) => void
  react: (text: string) => void
  report: (seat: number, name: string, why: ReportReason) => void
  sendVoice: (clip: Uint8Array<ArrayBuffer>) => void
  rematch: () => void
  rename: (name: string) => void
  leave: () => void
}

/** Connects while `code` is set. */
export function useTableRoom<A, V extends TableView>(party: string, code: string | null, name: string, clientId: string): TableRoom<A, V> {
  const [link, setLink] = useState<TableRoom<A, V>['link']>('closed')
  const [got, setGot] = useState<Extract<ServerMsg<V>, { t: 'state' }> | null>(null)
  const [clockSkew, setSkew] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [lastReaction, setReaction] = useState<TableRoom<A, V>['lastReaction']>(null)
  const [lastVoice, setVoice] = useState<{ from: number; clip: Uint8Array; at: number } | null>(null)
  const sock = useRef<PartySocket | null>(null)
  const nameRef = useRef(name)
  useEffect(() => {
    nameRef.current = name
  }, [name])

  useEffect(() => {
    if (!code) return
    setGot(null)
    setError(null)
    setLink(navigator.onLine ? 'connecting' : 'offline')
    const s = new PartySocket({ host: location.host, party, room: code })
    s.binaryType = 'arraybuffer'
    sock.current = s
    s.addEventListener('open', () => {
      setLink('open')
      s.send(JSON.stringify({ t: 'hello', clientId, name: nameRef.current } satisfies ClientMsg<A>))
    })
    s.addEventListener('close', () => setLink(navigator.onLine ? 'connecting' : 'offline'))
    s.addEventListener('message', (e: MessageEvent) => {
      if (typeof e.data !== 'string') {
        const clip = new Uint8Array(e.data as ArrayBuffer)
        const from = voiceSeat(clip)
        if (from !== null) setVoice({ from, clip, at: Date.now() })
        return
      }
      let m: ServerMsg<V>
      try {
        m = JSON.parse(e.data)
      } catch {
        return
      }
      if (m.t === 'state') {
        setGot(m)
        setSkew(m.now - Date.now())
      } else if (m.t === 'react') setReaction({ from: m.from, text: m.text, at: Date.now() })
      else {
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
      setGot(null)
    }
  }, [party, code, clientId])

  const send = useCallback((m: ClientMsg<A>) => sock.current?.send(JSON.stringify(m)), [])
  const view = got?.view ?? null

  return {
    link, error, clockSkew, lastReaction, lastVoice, view,
    room: got?.room ?? null,
    you: got?.you ?? null,
    start: () => send({ t: 'start' }),
    act: (a) => view && send({ t: 'act', a, ply: view.ply }),
    react: (text) => send({ t: 'react', text }),
    report: (seat, name, why) => send({ t: 'report', seat, name, why }),
    sendVoice: (clip) => sock.current?.send(clip),
    rematch: () => send({ t: 'rematch' }),
    rename: (n) => send({ t: 'rename', name: n }),
    leave: () => send({ t: 'leave' }),
  }
}
