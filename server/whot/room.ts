import { Server, type Connection } from 'partyserver'
import { MAX_SEATS, apply, dropOut, isLegal, newGame, nextSeat, stop as stopGame, viewFor, type Action, type GameState, type Seat } from '../../apps/whot/shared/game'
import { MAX_STRIKES, TURN_MS, normalizeCode, type RoomState, type ServerMsg } from '../../apps/whot/shared/protocol'
import { MAX_MSG_BYTES, byteSize, check, createLimiter, type Limiter } from '../limits'
import { MAX_CONNECTIONS, parseClientMsg } from './messages'
import { helloName, renameTo, validPair, type AssignedNames } from '../anon'
import { RoomChat } from '../chat'
import { endsEvenly, holdAlarm, mayAct, said, settle, sooner, tooSlow, type Players } from '../hold'
import type { HoldSay, HoldState } from '../../kit/shared/hold'
import { GroupReporter } from '../group'
import { Line, type LineState, type Seats } from '../queue'
import { dueActions, nextAlarm, type ClockState } from './schedule'

interface Stored extends HoldState, Seats {
  game: GameState | null // every hand and the market: never sent whole
  status: RoomState['status']
  turnDeadline: number | null
  ready: boolean[]
  dealAt: number | null // over: when the next round starts without the undecided
  strikes: number[] // turns missed in a row
  round: number
  wins: number[]
  cap: number
  names: AssignedNames // matched rooms: server-picked names for seats 0 and 1
  lastActive: number // epoch ms of the last connect or valid message
}

type ConnState = LineState

const perSeat = <T>(v: T): T[] => Array.from({ length: MAX_SEATS }, () => v)

// One Durable Object per room code. It is the source of truth: it holds the deck,
// checks every play, shows each player only their own cards, and runs the turn clock.
export class WhotRoom extends Server<Env> {
  static options = { hibernate: true }

  data!: Stored
  limiters = new Map<string, Limiter>() // best effort: lost on hibernation
  chat = new RoomChat(this.ctx.storage, this.env)
  group = new GroupReporter('whot')
  line = new Line(this, 'whot')

  freshData(): Stored {
    return {
      game: null,
      owners: perSeat(null),
      status: 'waiting',
      turnDeadline: null,
      hold: null,
      ask: null,
      ready: perSeat(false),
      dealAt: null,
      strikes: perSeat(0),
      round: 0,
      wins: perSeat(0),
      cap: MAX_SEATS,
      names: null,
      lastActive: Date.now(),
    }
  }

  async onStart() {
    this.data = (await this.ctx.storage.get<Stored>('data')) ?? this.freshData()
    this.data.hold ??= null // rooms stored before games could stand still
    this.data.ask ??= null
  }

  onConnect(conn: Connection<ConnState>) {
    if (!normalizeCode(this.name)) return conn.close(1008, 'Invalid room code')
    if (this.liveCount() > MAX_CONNECTIONS) return conn.close(1008, 'Room busy')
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
    const msg = oversize ? null : parseClientMsg(raw)
    const verdict = check(limiter, msg?.t ?? '', now)
    if (verdict === 'abuse') return conn.close(1008, 'Too many messages')
    // the player's screen is waiting on a move, so always answer it, even when it's ignored
    if (verdict === 'drop') return msg?.t === 'play' || msg?.t === 'draw' ? this.sendState(conn) : undefined
    if (!msg) return this.send(conn, { t: 'error', code: 'bad-msg', message: 'Bad message' })
    this.data.lastActive = now

    const seat = conn.state?.seat ?? null
    if (msg.t === 'hello') {
      if (seat === null) await this.hello(conn, msg.clientId, msg.name)
      return
    }
    if (seat === null) return this.line.message(conn, msg)
    // a seat can be given up from another tab, or taken over while its owner was away
    if (!this.data.owners[seat]) return

    switch (msg.t) {
      case 'start':
        if (this.data.status === 'waiting' && seat === this.host()) await this.deal()
        return
      case 'play':
        return this.act(conn, seat, msg.ply, { t: 'play', card: msg.card, shape: msg.shape })
      case 'draw':
        return this.act(conn, seat, msg.ply, { t: 'draw' })
      case 'react':
        this.broadcast(JSON.stringify({ t: 'react', from: seat, text: msg.text } satisfies ServerMsg))
        return this.chat.said(seat, this.data.owners[seat]!, msg.text)
      case 'report':
        return this.chat.report('whot', this.data.owners[seat]!, msg.seat, this.line.person(msg.seat), msg.name, msg.why)
      case 'rename': {
        const name = renameTo(this.data.names, msg.name) // matched rooms ignore renames
        if (!name) return
        this.data.owners[seat]!.name = name
        return this.commit()
      }
      case 'rematch':
        if (this.data.status !== 'over' || this.line.out().includes(seat)) return
        this.data.ready[seat] = true
        return this.commit() // deals, if that was everyone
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
      owner.goneSince = now // the others may only have been waiting for this player: saving deals
      await this.commit(conn.id)
    } else if (this.line.closed(conn, now) || this.liveCount(conn.id) === 0) {
      await this.commit(conn.id) // last socket gone: arm the cleanup alarm
    }
  }

  async onAlarm() {
    const due = dueActions(this.clock(), Date.now())
    if (due.cleanup) return this.cleanup()
    if (due.forfeit !== null) this.drop(due.forfeit)
    else if (due.timeout) this.timeout()
    else if (due.deal) this.line.dealLate()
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
      // friends get in line, and saving gives out the free seats
      if (!d.names && this.line.enter(conn, clientId, requested)) return this.commit()
      seat = d.names ? this.line.freeSeat(Date.now()) : -1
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
    if (d.status === 'waiting' && d.names && this.connected().length === 2) return this.deal()
    await this.commit()
  }

  async act(conn: Connection<ConnState>, seat: Seat, ply: number, action: Action) {
    const { game } = this.data
    if (!game || game.turn !== seat || game.ply !== ply || !isLegal(game, action) || !mayAct(this.data, seat, game.turn)) return this.sendState(conn) // resync, don't trust
    this.data.strikes[seat] = 0
    this.advance(apply(game, action))
    await this.commit()
  }

  /** Too slow: go to market for them. Miss a few in a row and they're out. */
  timeout() {
    const { game, strikes } = this.data
    if (!game) return
    if (++strikes[game.turn] >= MAX_STRIKES) {
      if (this.data.names) this.drop(game.turn)
      else tooSlow(this.data, game.turn, TURN_MS, Date.now())
    }
    else this.advance(apply(game, { t: 'draw' }, 'timeout'))
  }

  drop(seat: Seat) {
    if (this.inGame(seat)) this.advance(dropOut(this.data.game!, seat))
  }

  players(): Players {
    const { owners, game, names, status } = this.data
    return {
      playing: status === 'playing',
      friends: !names,
      active: game ? game.active.flatMap((on, i) => (on ? [i] : [])) : [],
      gone: (s) => owners[s]?.goneSince ?? null,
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
    this.advance(stopGame(this.data.game!))
  }

  async leave(seat: Seat) {
    if (endsEvenly(this.data, this.players(), seat)) this.stop()
    this.drop(seat)
    this.data.owners[seat] = null
    this.data.ready[seat] = false
    await this.commit()
  }

  // --- game flow ---

  async deal() {
    const here = this.connected()
    if (here.length >= 2) this.startRound(here)
    await this.commit()
  }

  startRound(here: Seat[]) {
    const d = this.data
    const active = perSeat(false).map((_, i) => here.includes(i))
    const starter = d.game ? nextSeat(active, d.game.starter) : here[0]
    d.round += 1
    d.played = here.slice()
    d.ready = perSeat(false)
    d.strikes = perSeat(0)
    d.status = 'playing'
    d.dealAt = null
    this.advance(newGame(active, starter))
  }

  advance(next: GameState) {
    const d = this.data
    d.game = next
    d.turnDeadline = next.result ? null : Date.now() + TURN_MS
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
    this.line.admit()
    settle(this.data, this.players(), Date.now())
    await this.ctx.storage.put('data', this.data)
    const at = sooner(sooner(nextAlarm(this.clock(closingId)), holdAlarm(this.data)), this.line.nextAt())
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
      ...this.line.state(),
    }
  }

  sendState(conn: Connection<ConnState>) {
    const seat = conn.state?.seat ?? null
    const watch = conn.state?.watch
    if (seat === null && watch === undefined) return // hasn't said hello yet
    const { game } = this.data
    this.send(conn, { t: 'state', room: this.publicRoom(), view: game && viewFor(game, seat), you: seat, watch, now: Date.now() })
  }

  send(conn: Connection, msg: ServerMsg) {
    conn.send(JSON.stringify(msg))
  }
}
