// The line of friends waiting for a seat, the same in every room. They see the table, never anyone's hand.
// When a round ends the winner stays, and the others swap with whoever has waited longest.
import type { Connection } from 'partyserver'
import type { OnlineGameId } from '../kit/shared/games'
import type { ReportReason } from '../kit/shared/chat'
import { REDEAL_MS } from '../kit/shared/table'
import { WATCH_MAX, WATCH_SEAT, type WatchState } from '../kit/shared/watch'
import { helloName, renameTo, type AssignedNames } from './anon'
import type { RoomChat } from './chat'

export const SEAT_GRACE_MS = 20_000 // between rounds, a seat waits this long for someone who dropped
export const IDLE_MS = 30_000 // friends are waiting: a winner who says nothing gives up the seat too
const LINE_GRACE_MS = 2 * 60_000 // your place in the line is kept this long

export interface Waiting {
  seat: number // WATCH_SEAT and up
  clientId: string
  name: string
  wins: number // from when they last sat here
  gone: number | null // since when
}

export const waitingIn = (line: Waiting[]) => line.filter((w) => w.gone === null)
export const publicLine = (line: Waiting[]) => waitingIn(line).map(({ seat, name }) => ({ seat, name }))

/** Joins the end of the line, or comes back to their place. Null when it's too long. */
export function enter(line: Waiting[], who: { clientId: string; name: string }): Waiting | null {
  const known = line.find((w) => w.clientId === who.clientId)
  if (known) return Object.assign(known, { name: who.name, gone: null })
  return waitingIn(line).length >= WATCH_MAX ? null : goBack(line, who)
}

/** From a seat to the end of the line. Call before the next one leaves the line, or they'd share a number. */
export function goBack(line: Waiting[], who: { clientId: string; name: string; wins?: number; gone?: number | null }): Waiting {
  let seat = WATCH_SEAT
  while (line.some((w) => w.seat === seat)) seat++
  const w = { seat, clientId: who.clientId, name: who.name, wins: who.wins ?? 0, gone: who.gone ?? null }
  line.push(w)
  return w
}

/** Forgets people who left the line a while ago. */
export const prune = (line: Waiting[], now: number) => line.filter((w) => w.gone === null || now - w.gone < LINE_GRACE_MS)

export const takeNext = (line: Waiting[]): Waiting | null => {
  const i = line.findIndex((w) => w.gone === null)
  return i < 0 ? null : line.splice(i, 1)[0]
}

/** Where everyone in the line sits: old sockets of someone who just sat down, or got up, follow them. */
export const follow = <S extends LineState>(conns: Iterable<Connection<S>>, from: (s: S) => boolean, to: LineState) => {
  for (const c of conns) if (c.state && from(c.state as S)) c.setState({ ...to } as S)
}

/** Who gives up their seat after a round: never the winner, and whoever has sat longest goes first. */
export const whoGoes = (played: number[], winner: number | null, since: (seat: number) => number, waiting: number) =>
  played
    .filter((s) => s !== winner)
    .sort((a, b) => since(a) - since(b))
    .slice(0, Math.max(0, Math.min(waiting, played.length - 1)))

export const graceOver = (goneSince: number | null, now: number) => goneSince !== null && now - goneSince >= SEAT_GRACE_MS

// ---------- rooms with numbered seats (server/whot, server/table) ----------

export interface Owner {
  clientId: string
  name: string
  goneSince: number | null // set while disconnected
  since?: number // when they sat down
}

export interface Seats {
  owners: (Owner | null)[]
  status: 'waiting' | 'playing' | 'over'
  game: { result: { winner: number | null } | null } | null
  ready: boolean[]
  strikes: number[]
  wins: number[]
  dealAt: number | null
  cap: number
  names: AssignedNames
  line?: Waiting[]
  played?: number[] // seats dealt into the last round, still with the same person
}

export interface LineState {
  seat: number | null
  watch?: number // their number in the line
}

interface Host {
  data: Seats
  min?: number
  chat: RoomChat
  inGame(seat: number): boolean
  connected(): number[]
  startRound(here: number[]): void
  getConnections<T>(): Iterable<Connection<T>>
  broadcast(msg: string): void
  commit(): Promise<void>
  /** Someone sat down. */
  seated?(seat: number): void
}

type WatcherMsg = { t: 'react'; text: string } | { t: 'report'; seat: number; name: string; why: ReportReason } | { t: 'rename'; name: string } | { t: 'leave' } | { t: string }

export class Line {
  private room: Host
  private game: OnlineGameId

  constructor(room: Host, game: OnlineGameId) {
    this.room = room
    this.game = game
  }

  private get line() {
    return (this.room.data.line ??= [])
  }
  private get min() {
    return this.room.min ?? 2
  }

  /** In matched rooms nobody waits. */
  enter(conn: Connection<LineState>, clientId: string, requested: string): boolean {
    const w = enter(this.line, { clientId, name: helloName(null, 0, requested) })
    if (!w) return false
    conn.setState({ seat: null, watch: w.seat })
    return true
  }

  private of(conn: Connection<LineState>) {
    const seat = conn.state?.watch
    return seat === undefined ? null : (this.line.find((w) => w.seat === seat) ?? null)
  }

  /** A socket closed. True if someone lost their place on screen. */
  closed(conn: Connection<LineState>, now: number): boolean {
    const w = this.of(conn)
    if (!w) return false
    for (const c of this.room.getConnections<LineState>()) if (c.id !== conn.id && c.state?.watch === w.seat) return false
    w.gone = now
    return true
  }

  /** Who sits, or waits, there. */
  person(seat: number): { clientId: string; name: string } | null {
    return (seat >= WATCH_SEAT ? this.line.find((w) => w.seat === seat) : this.room.data.owners[seat]) ?? null
  }

  async message(conn: Connection<LineState>, msg: WatcherMsg) {
    const w = this.of(conn)
    if (!w) return
    if (msg.t === 'react' && 'text' in msg) {
      this.room.broadcast(JSON.stringify({ t: 'react', from: w.seat, text: msg.text }))
      await this.room.chat.said(w.seat, w, msg.text)
    } else if (msg.t === 'report' && 'why' in msg) await this.room.chat.report(this.game, w, msg.seat, this.person(msg.seat), msg.name, msg.why)
    else if (msg.t === 'rename' && 'name' in msg) {
      w.name = renameTo(null, msg.name) ?? w.name
      await this.room.commit()
    } else if (msg.t === 'leave') {
      this.room.data.line = this.line.filter((x) => x !== w)
      conn.setState({ seat: null })
      await this.room.commit()
    }
  }

  freeSeat(now: number): number {
    const { owners, cap, names } = this.room.data
    const empty = owners.findIndex((o, i) => i < cap && !o)
    return empty >= 0 ? empty : owners.findIndex((o, i) => i < cap && !this.room.inGame(i) && (names ? o!.goneSince !== null : graceOver(o!.goneSince, now)))
  }

  private sit(seat: number, w: Waiting) {
    const d = this.room.data
    d.owners[seat] = { clientId: w.clientId, name: w.name, goneSince: null, since: Date.now() }
    d.wins[seat] = w.wins
    d.strikes[seat] = 0
    d.ready[seat] = d.status !== 'waiting' // newcomers are here to play
    d.played = d.played?.filter((s) => s !== seat)
    follow(this.room.getConnections<LineState>(), (s) => s.watch === w.seat, { seat })
    this.room.seated?.(seat)
  }

  /** Before every save: free seats go to whoever is waiting, and the next round starts if it can. */
  admit() {
    const d = this.room.data
    if (d.names) return this.dealIfReady()
    const now = Date.now()
    d.line = prune(this.line, now)
    for (let seat; waitingIn(d.line).length && (seat = this.freeSeat(now)) >= 0; ) this.sit(seat, takeNext(d.line)!)
    this.dealIfReady()
  }

  /** The seats that go to the line when the next round starts. */
  out(): number[] {
    const d = this.room.data
    const waiting = d.names || d.status !== 'over' ? 0 : waitingIn(this.line).length
    if (!waiting) return []
    const here = this.room.connected()
    return whoGoes((d.played ?? []).filter((s) => here.includes(s)), d.game?.result?.winner ?? null, (s) => d.owners[s]?.since ?? 0, waiting).filter((s) => !d.ready[s])
  }

  private swap(out: number[]) {
    const d = this.room.data
    for (const seat of out) {
      if (!waitingIn(this.line).length) return
      const o = d.owners[seat]!
      const back = goBack(this.line, { clientId: o.clientId, name: o.name, wins: d.wins[seat] })
      follow(this.room.getConnections<LineState>(), (s) => s.seat === seat, { seat: null, watch: back.seat })
      this.sit(seat, takeNext(this.line)!)
    }
  }

  /** Everyone who stays wants another: deal. Only some do: give the rest a moment, then deal without them. */
  dealIfReady() {
    const d = this.room.data
    if (d.status !== 'over') return
    const here = this.room.connected()
    const out = this.out()
    const stay = here.filter((s) => !out.includes(s))
    const ready = stay.filter((s) => d.ready[s])
    if (ready.length === stay.length && ready.length + out.length >= this.min) {
      this.swap(out)
      return this.room.startRound(this.room.connected())
    }
    const waiting = d.names ? 0 : waitingIn(this.line).length
    if (ready.length + Math.min(waiting, here.length - ready.length) < this.min) d.dealAt = null
    else d.dealAt = Math.min(d.dealAt ?? Infinity, Date.now() + (ready.length + out.length >= this.min && ready.length ? REDEAL_MS : IDLE_MS))
  }

  /** Time's up: whoever said nothing makes room too, as far as the line goes. */
  dealLate() {
    const d = this.room.data
    const out = this.out()
    const quiet = this.room.connected().filter((s) => !d.ready[s] && !out.includes(s))
    this.swap([...out, ...quiet].slice(0, d.names ? 0 : waitingIn(this.line).length))
    const here = this.room.connected().filter((s) => d.ready[s])
    d.dealAt = null
    if (here.length >= this.min) this.room.startRound(here)
  }

  /** When a seat left empty goes to the line. */
  nextAt(): number | null {
    const { owners, names } = this.room.data
    if (names || !waitingIn(this.line).length) return null
    const times = owners.flatMap((o, i) => (o && o.goneSince !== null && !this.room.inGame(i) ? [o.goneSince + SEAT_GRACE_MS] : []))
    return times.length ? Math.min(...times) : null
  }

  state(): WatchState {
    return { watchers: publicLine(this.line), out: this.out() }
  }
}
