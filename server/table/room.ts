import { Server, type Connection } from 'partyserver'
import type { OnlineGameId } from '../../kit/shared/games'
import { normalizeCode } from '../../kit/shared/rooms'
import { REDEAL_MS, nextSeat, type RoomState, type Rules, type Seat, type ServerMsg, type TableState, type TableView } from '../../kit/shared/table'
import { CALM, LIVE, MAX_MSG_BYTES, byteSize, check, createLimiter, type Limiter } from '../limits'
import { maxConnections, parseClientMsg } from './messages'
import { helloName, renameTo, validPair, type AssignedNames } from '../anon'
import { RoomChat } from '../chat'
import { endsEvenly, holdAlarm, mayAct, said, settle, sooner, tooSlow, type Players } from '../hold'
import type { HoldSay, HoldState } from '../../kit/shared/hold'
import { GroupReporter } from '../group'
import { dueActions, nextAlarm, type ClockState } from '../whot/schedule'

interface Owner {
  clientId: string
  name: string
  goneSince: number | null // set while disconnected
}

interface Stored<S> extends HoldState {
  game: S | null // may hold secrets: never sent whole
  owners: (Owner | null)[]
  status: RoomState['status']
  turnDeadline: number | null
  clockKey?: string // live games: which part of the game the deadline is for
  ready: boolean[]
  dealAt: number | null // over: when the next round starts without the undecided
  strikes: number[] // turns missed in a row
  round: number
  wins: number[]
  cap: number
  names: AssignedNames // matched rooms: server-picked names for seats 0 and 1
  lastActive: number // epoch ms of the last connect or valid message
}

type ConnState = { seat: Seat | null; seen?: number }

const SAVE_MS = 3000 // live games: small moves are written down this often

// One Durable Object per room code, for any game that comes as `Rules`. It is the source of truth:
// it rolls the dice, checks every move, shows each player only their own view, and runs the turn clock.
export abstract class TableRoom<S extends TableState, A, V extends TableView> extends Server<Env> {
  static options = { hibernate: true }

  abstract rules: Rules<S, A, V>
  abstract game: OnlineGameId
  data!: Stored<S>
  limiters = new Map<string, Limiter>() // best effort: lost on hibernation
  chat = new RoomChat(this.ctx.storage, this.env)
  private reporter: GroupReporter | null = null
  private saving: ReturnType<typeof setTimeout> | null = null

  get group() {
    return (this.reporter ??= new GroupReporter(this.game))
  }

  get min() {
    return this.rules.min ?? 2
  }

  perSeat<T>(v: T): T[] {
    return Array.from({ length: this.rules.seats }, () => v)
  }

  freshData(): Stored<S> {
    return {
      game: null,
      owners: this.perSeat(null),
      status: 'waiting',
      turnDeadline: null,
      hold: null,
      ask: null,
      ready: this.perSeat(false),
      dealAt: null,
      strikes: this.perSeat(0),
      round: 0,
      wins: this.perSeat(0),
      cap: this.rules.seats,
      names: null,
      lastActive: Date.now(),
    }
  }

  async onStart() {
    await this.prepare()
    this.data = (await this.ctx.storage.get<Stored<S>>('data')) ?? this.freshData()
    this.data.hold ??= null // rooms stored before games could stand still
    this.data.ask ??= null
  }

  /** Anything the rules need before they can judge a move. */
  async prepare() {}

  onConnect(conn: Connection<ConnState>) {
    if (!normalizeCode(this.name)) return conn.close(1008, 'Invalid room code')
    if (this.liveCount() > maxConnections(this.rules.seats)) return conn.close(1008, 'Room busy')
    this.data.lastActive = Date.now()
    conn.setState({ seat: null })
  }

  async onMessage(conn: Connection<ConnState>, raw: string | ArrayBuffer | ArrayBufferView) {
    const now = Date.now()
    let limiter = this.limiters.get(conn.id)
    if (!limiter) this.limiters.set(conn.id, (limiter = createLimiter(now)))
    if (typeof raw !== 'string') {
      // the only binary message is a voice note
      const verdict = check(limiter, 'voice', now)
      if (verdict === 'abuse') return conn.close(1008, 'Too many messages')
      const seat = conn.state?.seat ?? null
      const owner = seat === null ? null : this.data.owners[seat]
      if (verdict === 'drop' || seat === null || !owner) return
      this.data.lastActive = now
      const clip = await this.chat.voice(seat, owner, raw)
      if (clip) this.broadcast(clip, [conn.id])
      return
    }
    const oversize = byteSize(raw) > MAX_MSG_BYTES
    // Parsing is cheap (<= 1 KB) and gives the type for per-type cooldowns.
    const msg = oversize ? null : parseClientMsg(raw, this.rules.parse)
    const { live } = this.rules
    const verdict = check(limiter, msg?.t ?? '', now, live ? LIVE : CALM)
    if (live && msg?.t === 'act' && conn.state) conn.setState({ ...conn.state, seen: msg.ply })
    if (verdict === 'abuse') return conn.close(1008, 'Too many messages')
    // the player's screen is waiting on a move, so always answer it, even when it's ignored
    if (verdict === 'drop') return msg?.t === 'act' ? this.sendState(conn) : undefined
    if (!msg) return this.send(conn, { t: 'error', code: 'bad-msg', message: 'Bad message' })
    this.data.lastActive = now

    const seat = conn.state?.seat ?? null
    if (msg.t === 'hello') {
      if (seat === null) await this.hello(conn, msg.clientId, msg.name)
      return
    }
    // a seat can be given up from another tab, or taken over while its owner was away
    if (seat === null || !this.data.owners[seat]) return

    switch (msg.t) {
      case 'start':
        if (this.data.status === 'waiting' && seat === this.host()) await this.deal()
        return
      case 'act':
        return this.act(conn, seat, msg.ply, msg.a)
      case 'react':
        this.broadcast(JSON.stringify({ t: 'react', from: seat, text: msg.text } satisfies ServerMsg<V>))
        return this.chat.said(seat, this.data.owners[seat]!, msg.text)
      case 'report':
        return this.chat.report(this.game, this.data.owners[seat]!, msg.seat, this.data.owners[msg.seat] ?? null, msg.name, msg.why)
      case 'rename': {
        const name = renameTo(this.data.names, msg.name) // matched rooms ignore renames
        if (!name) return
        this.data.owners[seat]!.name = name
        return this.commit()
      }
      case 'rematch':
        if (this.data.status !== 'over') return
        this.data.ready[seat] = true
        this.dealIfReady()
        return this.commit()
      case 'hold':
        return this.holdSaid(seat, msg.say)
      case 'leave':
        return this.leave(seat)
    }
  }

  async onClose(conn: Connection<ConnState>) {
    this.limiters.delete(conn.id)
    if (!normalizeCode(this.name)) return
    const now = Date.now()
    this.data.lastActive = now
    const seat = conn.state?.seat ?? null
    const owner = seat === null ? null : this.data.owners[seat]
    if (seat !== null && owner && !this.seatLive(seat, conn.id)) {
      owner.goneSince = now
      this.dealIfReady() // the others may only have been waiting for this player
      await this.commit(conn.id)
    } else if (this.liveCount(conn.id) === 0) {
      await this.commit(conn.id) // last socket gone: arm the cleanup alarm
    }
  }

  async onAlarm() {
    const due = dueActions(this.clock(), Date.now())
    if (due.cleanup) return this.cleanup()
    if (due.forfeit !== null) this.drop(due.forfeit)
    else if (due.timeout) this.timeout()
    else if (due.deal) this.startRound(this.connected().filter((s) => this.data.ready[s]))
    await this.commit() // reschedules any remaining alarm
  }

  // --- RPC (Worker only: Durable Object methods are not reachable over HTTP) ---

  /** Called by the Lobby before telling a matched pair the code. False if the code is taken. */
  async initMatch(names: [string, string]): Promise<boolean> {
    const d = this.data
    if (!normalizeCode(this.name) || !validPair(names)) return false
    if (d.owners.some(Boolean) || d.round || d.names || this.liveCount() > 0) return false
    d.names = names
    d.cap = 2
    d.lastActive = Date.now()
    await this.commit()
    return true
  }

  // --- actions ---

  async hello(conn: Connection<ConnState>, clientId: string, requested: string) {
    const d = this.data
    // friends back from another game: clear away the old result and wait for a new deal
    if (d.status === 'over' && !d.names && !this.connected().length) {
      d.status = 'waiting'
      d.game = null
      d.dealAt = null
    }
    let seat = d.owners.findIndex((o) => o?.clientId === clientId)
    if (seat < 0) {
      seat = this.freeSeat()
      if (seat < 0) {
        this.send(conn, { t: 'error', code: 'full', message: 'This room is full' })
        return conn.close(1000, 'Room full')
      }
      d.wins[seat] = 0
      d.strikes[seat] = 0
      d.ready[seat] = d.status !== 'waiting' // newcomers are here to play
      d.owners[seat] = { clientId, name: '', goneSince: null }
    }
    const owner = d.owners[seat]!
    owner.goneSince = null
    owner.name = helloName(d.names, seat, requested)
    conn.setState({ seat })
    if (d.status === 'playing' && this.rules.join && !d.game!.active[seat]) this.advance(this.rules.join(d.game!, seat))
    if (d.status === 'waiting' && d.names && this.connected().length === 2) return this.deal()
    await this.commit()
  }

  /** An empty seat, or one whose owner wandered off and isn't in the current game. */
  freeSeat(): number {
    const { owners, cap } = this.data
    const empty = owners.findIndex((o, i) => i < cap && !o)
    return empty >= 0 ? empty : owners.findIndex((o, i) => i < cap && o!.goneSince !== null && !this.inGame(i))
  }

  async act(conn: Connection<ConnState>, seat: Seat, ply: number, action: A) {
    const { game } = this.data
    const { live } = this.rules
    if (this.data.status !== 'playing' || !game || (!live && game.ply !== ply) || !this.rules.legal(game, seat, action) || !mayAct(this.data, seat, game.turn)) return this.sendState(conn) // resync, don't trust
    this.data.strikes[seat] = 0
    const next = this.rules.apply(game, seat, action)
    this.advance(next)
    if (!live || !this.rules.quiet?.(game, next, action)) return this.commit()
    this.broadcast(JSON.stringify({ t: 'did', seat, a: action } satisfies ServerMsg<V, A>), [conn.id])
    this.saving ??= setTimeout(() => {
      this.saving = null
      void this.ctx.storage.put('data', this.data)
    }, SAVE_MS)
  }

  /** Too slow: the rules say what happens. Miss a few in a row and they're out. */
  timeout() {
    const { game, strikes } = this.data
    if (!game) return
    if (this.rules.live) this.advance(this.rules.timeout(game))
    else if (++strikes[game.turn] >= this.rules.strikes) {
      if (this.data.names) this.drop(game.turn, 'timeout')
      else tooSlow(this.data, game.turn, this.rules.turnMs, Date.now())
    }
    else this.advance(this.rules.timeout(game))
  }

  drop(seat: Seat, why: 'forfeit' | 'timeout' = 'forfeit') {
    if (this.inGame(seat)) this.advance(this.rules.dropOut(this.data.game!, seat, why))
  }

  players(): Players {
    const { owners, game, names, status } = this.data
    return {
      playing: status === 'playing',
      friends: !names,
      active: game ? game.active.flatMap((on, i) => (on ? [i] : [])) : [],
      gone: (s) => owners[s]?.goneSince ?? null,
      carryOn: this.rules.carryOn,
      noPause: this.rules.noPause,
    }
  }

  async holdSaid(seat: Seat, say: HoldSay) {
    const d = this.data
    const todo = said(d, this.players(), seat, say, Date.now())
    if (todo === 'end') this.stop()
    else if (todo === 'skip') this.drop(d.hold!.seat)
    else if (todo === 'wait') d.strikes[d.game!.turn] = 0
    await this.commit()
  }

  /** Left there: nobody wins. */
  stop() {
    this.advance({ ...this.data.game!, result: { winner: null, reason: 'stopped' } })
  }

  async leave(seat: Seat) {
    if (endsEvenly(this.data, this.players(), seat)) this.stop()
    this.drop(seat)
    this.data.owners[seat] = null
    this.data.ready[seat] = false
    this.dealIfReady()
    await this.commit()
  }

  // --- game flow ---

  /** Everyone wants another: deal. Only some do: give the rest a moment, then deal without them. */
  dealIfReady() {
    const d = this.data
    if (d.status !== 'over') return
    const here = this.connected()
    const ready = here.filter((s) => d.ready[s])
    if (ready.length < this.min) d.dealAt = null
    else if (ready.length === here.length) this.startRound(here)
    else d.dealAt ??= Date.now() + REDEAL_MS
  }

  async deal() {
    const here = this.connected()
    if (here.length >= this.min) this.startRound(here)
    await this.commit()
  }

  startRound(here: Seat[]) {
    const d = this.data
    const active = this.perSeat(false).map((_, i) => here.includes(i))
    const starter = d.game ? nextSeat(active, d.game.starter) : here[0]
    d.round += 1
    d.ready = this.perSeat(false)
    d.strikes = this.perSeat(0)
    d.status = 'playing'
    d.dealAt = null
    d.clockKey = undefined
    this.advance(this.rules.newGame(active, starter))
  }

  advance(next: S) {
    const d = this.data
    if (this.rules.live) {
      const clock = this.rules.clock?.(next) ?? null
      if (clock?.key !== d.clockKey) d.turnDeadline = clock && Date.now() + clock.ms
      d.clockKey = clock?.key
    }
    // offering a draw isn't a move, so it doesn't buy more time
    else if (!d.game || next.ply !== d.game.ply || !d.turnDeadline) d.turnDeadline = Date.now() + this.rules.turnMs
    if (next.result) d.turnDeadline = null
    d.game = next
    if (!next.result) return
    d.status = 'over'
    d.dealAt = null
    if (next.result.winner === null || d.names) return
    d.wins[next.result.winner] += 1
    this.group.won(d.owners[next.result.winner]?.clientId)
  }

  // --- helpers ---

  inGame(seat: Seat) {
    const { status, game } = this.data
    return status === 'playing' && !!game?.active[seat]
  }

  connected(): Seat[] {
    return this.data.owners.flatMap((o, i) => (o && o.goneSince === null ? [i] : []))
  }

  host(): Seat | null {
    return this.connected()[0] ?? null
  }

  seatLive(seat: Seat, exceptId: string) {
    for (const c of this.getConnections<ConnState>()) if (c.id !== exceptId && c.state?.seat === seat) return true
    return false
  }

  // Sockets currently open, ignoring one that is closing.
  liveCount(exceptId?: string) {
    let n = 0
    for (const c of this.getConnections()) if (c.id !== exceptId) n++
    return n
  }

  clock(exceptId?: string): ClockState {
    const { status, turnDeadline, dealAt, owners, lastActive } = this.data
    return {
      status, turnDeadline, dealAt, lastActive,
      goneSince: owners.map((o, i) => (o && this.inGame(i) && !this.data.hold ? o.goneSince : null)),
      live: this.liveCount(exceptId),
    }
  }

  // Idle rooms vanish: wipe storage and start over so the code can be reused.
  async cleanup() {
    await this.ctx.storage.deleteAlarm()
    await this.ctx.storage.deleteAll()
    this.data = this.freshData()
    this.limiters.clear()
  }

  async commit(closingId?: string) {
    settle(this.data, this.players(), Date.now())
    await this.ctx.storage.put('data', this.data)
    const at = sooner(nextAlarm(this.clock(closingId)), holdAlarm(this.data))
    if (at !== null) await this.ctx.storage.setAlarm(at)
    else await this.ctx.storage.deleteAlarm()
    if (!this.data.names) this.group.sync(this.ctx, this.env, this.name, this.data.status === 'playing')
    for (const c of this.getConnections<ConnState>()) if (c.id !== closingId) this.sendState(c)
  }

  publicRoom(): RoomState {
    const d = this.data
    return {
      code: this.name,
      seats: d.owners.map((o) => o && { name: o.name, connected: o.goneSince === null }),
      cap: d.cap,
      host: this.host(),
      status: d.status,
      turnDeadline: d.turnDeadline,
      hold: d.hold,
      ask: d.ask,
      ready: d.ready,
      round: d.round,
      anonymous: !!d.names,
      wins: d.wins,
    }
  }

  sendState(conn: Connection<ConnState>) {
    const seat = conn.state?.seat ?? null
    if (seat === null) return // not seated yet: nothing to see
    const { game } = this.data
    this.send(conn, { t: 'state', room: this.publicRoom(), view: game && this.rules.view(game, seat), you: seat, now: Date.now(), seen: conn.state?.seen })
  }

  send(conn: Connection, msg: ServerMsg<V>) {
    conn.send(JSON.stringify(msg))
  }
}
