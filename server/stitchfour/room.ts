import { Server, type Connection } from 'partyserver'
import { canPlay, fromMoves, other, type Player } from '../../apps/stitchfour/shared/game'
import {
  TURN_MS,
  addResult,
  emptyScore,
  normalizeCode,
  type EndReason,
  type RoomState,
  type ServerMsg,
} from '../../apps/stitchfour/shared/protocol'
import { MAX_MSG_BYTES, byteSize, check, createLimiter, type Limiter } from '../limits'
import { MAX_CONNECTIONS, parseClientMsg } from './messages'
import { helloName, renameTo, validPair, type AssignedNames } from '../anon'
import { RoomChat } from '../chat'
import { endsEvenly, holdAlarm, mayAct, said, settle, sooner, tooSlow, type Players } from '../hold'
import type { HoldSay } from '../../kit/shared/hold'
import { GroupReporter } from '../group'
import { dueActions, nextAlarm, type ClockState } from './schedule'

interface SeatRecord {
  clientId: string
  name: string
  goneSince: number | null // set while disconnected
}

interface Stored {
  room: RoomState
  owners: { 1: SeatRecord | null; 2: SeatRecord | null }
  lastActive: number // epoch ms of the last connect or valid message
  names: AssignedNames // matched rooms: server-picked names for seat 1 and 2
}

type ConnState = { seat: Player | null }

// One Durable Object per room code. It is the source of truth: it validates
// every move, runs the turn clock and handles forfeits via alarms.
export class StitchRoom extends Server<Env> {
  static options = { hibernate: true }

  data!: Stored
  limiters = new Map<string, Limiter>() // best effort: lost on hibernation
  chat = new RoomChat(this.ctx.storage, this.env)
  group = new GroupReporter('stitchfour')

  freshData(): Stored {
    return {
      room: {
        code: this.name,
        seats: { 1: null, 2: null },
        moves: [],
        starter: 1,
        status: 'waiting',
        result: null,
        turnDeadline: null,
        hold: null,
        ask: null,
        rematch: { 1: false, 2: false },
        round: 1,
        anonymous: false,
        score: emptyScore(),
      },
      owners: { 1: null, 2: null },
      lastActive: Date.now(),
      names: null,
    }
  }

  async onStart() {
    this.data = (await this.ctx.storage.get<Stored>('data')) ?? this.freshData()
    this.data.lastActive ??= Date.now() // rooms stored before cleanup existed
    this.data.room.anonymous ??= false // rooms stored before matchmaking existed
    this.data.names ??= null
    this.data.room.hold ??= null // rooms stored before games could stand still
    this.data.room.ask ??= null
    this.data.room.score ??= emptyScore() // rooms stored before scores existed
  }

  onConnect(conn: Connection<ConnState>) {
    if (!normalizeCode(this.name)) {
      conn.close(1008, 'Invalid room code')
      return
    }
    if (this.liveCount() > MAX_CONNECTIONS) {
      conn.close(1008, 'Room busy')
      return
    }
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
    if (verdict === 'drop') return
    if (!msg) return this.badMsg(conn)
    this.data.lastActive = now
    const seat = conn.state?.seat ?? null

    switch (msg.t) {
      case 'hello':
        if (seat) return
        return this.hello(conn, msg.clientId, msg.name)
      case 'move':
        if (seat) await this.move(conn, seat, msg.col, msg.ply)
        return
      case 'react':
        if (!seat || !this.data.owners[seat]) return
        this.broadcastMsg({ t: 'react', from: seat, text: msg.text })
        return this.chat.said(seat, this.data.owners[seat], msg.text)
      case 'report':
        if (!seat || !this.data.owners[seat]) return
        return this.chat.report('stitchfour', this.data.owners[seat], msg.seat, msg.seat === 1 || msg.seat === 2 ? this.data.owners[msg.seat] : null, msg.name, msg.why)
      case 'rename':
        if (seat) {
          const name = renameTo(this.data.names, msg.name) // matched rooms ignore renames
          if (!name) return
          this.data.owners[seat]!.name = name
          this.data.room.seats[seat] = { ...this.data.room.seats[seat]!, name }
          await this.commit()
        }
        return
      case 'rematch':
        if (seat) await this.rematch(seat)
        return
      case 'hold':
        if (seat) await this.holdSaid(seat, msg.say)
        return
      case 'leave':
        if (seat) await this.leave(seat)
        return
    }
  }

  async onClose(conn: Connection<ConnState>) {
    this.limiters.delete(conn.id)
    if (!normalizeCode(this.name)) return
    const now = Date.now()
    this.data.lastActive = now
    const seat = conn.state?.seat
    const owner = seat ? this.data.owners[seat] : null
    if (seat && owner && !this.hasLiveConnection(seat, conn.id)) {
      owner.goneSince = now
      this.data.room.seats[seat] = { name: owner.name, connected: false }
      await this.commit(conn.id)
    } else if (this.liveCount(conn.id) === 0) {
      await this.commit(conn.id) // last socket gone: arm the cleanup alarm
    }
  }

  async onAlarm() {
    const now = Date.now()
    const { room } = this.data
    const due = dueActions(this.clock(), now)
    if (due.cleanup) return this.cleanup()
    // Forfeit beats timeout if both are due.
    if (due.forfeit) {
      this.finish(other(due.forfeit), 'forfeit')
    } else if (due.timeout) {
      const turn = fromMoves(room.moves, room.starter).turn
      if (this.data.names) this.finish(other(turn), 'timeout')
      else tooSlow(room, turn, TURN_MS, now)
    }
    await this.commit() // reschedules any remaining alarm
  }

  // --- RPC (Worker only: Durable Object methods are not reachable over HTTP) ---

  /** Called by the Lobby before telling a matched pair the code. False if the code is taken. */
  async initMatch(names: [string, string]): Promise<boolean> {
    if (!normalizeCode(this.name) || !validPair(names)) return false
    const { owners, room } = this.data
    if (owners[1] || owners[2] || room.moves.length || this.data.names || this.liveCount() > 0) return false
    this.data.names = names
    room.anonymous = true
    this.data.lastActive = Date.now()
    await this.commit()
    return true
  }

  // --- actions ---

  /** Nobody is connected in this seat (and no game is waiting for them). */
  isFree(seat: Player) {
    const owner = this.data.owners[seat]
    return !owner || (owner.goneSince !== null && this.data.room.status !== 'playing' && !this.data.names)
  }

  /** Clear away a finished game so the next two can start fresh. */
  clearBoard() {
    const { room } = this.data
    room.status = 'waiting'
    room.round += 1
    room.starter = other(room.starter)
    room.moves = []
    room.result = null
    room.rematch = { 1: false, 2: false }
  }

  async hello(conn: Connection<ConnState>, clientId: string, requested: string) {
    const { owners, room } = this.data
    // friends back from another game
    if (room.status === 'over' && !this.data.names && this.isFree(1) && this.isFree(2)) this.clearBoard()
    let seat: Player | null = owners[1]?.clientId === clientId ? 1 : owners[2]?.clientId === clientId ? 2 : null
    if (!seat) {
      seat = !owners[1] ? 1 : !owners[2] ? 2 : this.isFree(1) ? 1 : this.isFree(2) ? 2 : null
      if (!seat) {
        this.send(conn, { t: 'error', code: 'full', message: 'This room already has two players' })
        conn.close(1000, 'Room full')
        return
      }
      owners[seat] = { clientId, name: '', goneSince: null }
      room.score = emptyScore() // new pairing, fresh score
      if (room.status === 'over' && !this.data.names) this.clearBoard()
    }
    const name = helloName(this.data.names, seat - 1, requested)
    owners[seat]!.goneSince = null
    owners[seat]!.name = name
    room.seats[seat] = { name, connected: true }
    conn.setState({ seat })

    if (room.status === 'waiting' && room.seats[1]?.connected && room.seats[2]?.connected) {
      room.status = 'playing'
      room.turnDeadline = Date.now() + TURN_MS
    }
    await this.commit()
  }

  async move(conn: Connection<ConnState>, seat: Player, col: number, ply: number) {
    const { room } = this.data
    const state = fromMoves(room.moves, room.starter)
    if (room.status !== 'playing' || state.turn !== seat || ply !== room.moves.length || !canPlay(state, col) || !mayAct(room, seat, state.turn)) {
      // Resync the client instead of trusting it.
      return this.sendState(conn)
    }
    room.moves = [...room.moves, col]
    const next = fromMoves(room.moves, room.starter)
    if (next.winner) this.finish(next.winner, 'four')
    else if (next.draw) this.finish(0, 'draw')
    else room.turnDeadline = Date.now() + TURN_MS
    await this.commit()
  }

  async rematch(seat: Player) {
    const { room } = this.data
    if (room.status !== 'over') return
    room.rematch[seat] = true
    if (room.rematch[1] && room.rematch[2]) {
      room.round += 1
      room.starter = other(room.starter)
      room.moves = []
      room.result = null
      room.rematch = { 1: false, 2: false }
      const both = room.seats[1]?.connected && room.seats[2]?.connected
      room.status = both ? 'playing' : 'waiting'
      room.turnDeadline = both ? Date.now() + TURN_MS : null
    }
    await this.commit()
  }

  players(): Players {
    const { room, owners, names } = this.data
    return { playing: room.status === 'playing', friends: !names, active: [1, 2], gone: (s) => owners[s as Player]?.goneSince ?? null }
  }

  async holdSaid(seat: Player, say: HoldSay) {
    if (said(this.data.room, this.players(), seat, say, Date.now()) === 'end') this.finish(0, 'stopped')
    await this.commit()
  }

  async leave(seat: Player) {
    const { room } = this.data
    if (endsEvenly(room, this.players(), seat)) this.finish(0, 'stopped')
    if (room.status === 'playing') this.finish(other(seat), 'forfeit')
    this.data.owners[seat] = null
    room.seats[seat] = null
    await this.commit()
  }

  // --- helpers ---

  finish(winner: Player | 0, reason: EndReason) {
    const { room } = this.data
    room.status = 'over'
    room.result = { winner, reason }
    room.turnDeadline = null
    room.rematch = { 1: false, 2: false }
    if (room.anonymous || reason === 'stopped') return
    room.score = addResult(room.score, winner)
    if (winner) this.group.won(this.data.owners[winner]?.clientId)
  }

  hasLiveConnection(seat: Player, exceptId: string) {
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
    const { room, owners, lastActive } = this.data
    return {
      status: room.status,
      turnDeadline: room.turnDeadline,
      goneSince: room.hold ? { 1: null, 2: null } : { 1: owners[1]?.goneSince ?? null, 2: owners[2]?.goneSince ?? null },
      lastActive,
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
    settle(this.data.room, this.players(), Date.now())
    await this.ctx.storage.put('data', this.data)
    const at = sooner(nextAlarm(this.clock(closingId)), holdAlarm(this.data.room))
    if (at !== null) await this.ctx.storage.setAlarm(at)
    else await this.ctx.storage.deleteAlarm()
    if (!this.data.room.anonymous) this.group.sync(this.ctx, this.env, this.name, this.data.room.status === 'playing')
    for (const c of this.getConnections<ConnState>()) if (c.id !== closingId) this.sendState(c)
  }

  badMsg(conn: Connection) {
    this.send(conn, { t: 'error', code: 'bad-msg', message: 'Bad message' })
  }

  sendState(conn: Connection<ConnState>) {
    this.send(conn, { t: 'state', room: this.data.room, you: conn.state?.seat ?? null, now: Date.now() })
  }

  send(conn: Connection, msg: ServerMsg) {
    conn.send(JSON.stringify(msg))
  }

  broadcastMsg(msg: ServerMsg) {
    this.broadcast(JSON.stringify(msg))
  }
}
