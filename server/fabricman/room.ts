// One Durable Object per room code. It runs the real versus game at 60 steps a second,
// takes each player's swipes, and sends snapshots 20 times a second. Rooms live in memory:
// when everyone has gone for a while, Cloudflare evicts the object and the room is gone.
import { DurableObject } from 'cloudflare:workers'
import { Game, STEP, PENALTIES, type GameEvent } from '../../apps/fabricman/src/game/game'
import type { Difficulty } from '../../apps/fabricman/src/game/levels'
import type { Dir } from '../../apps/fabricman/src/game/maze'
import { cleanName, normalizeCode } from '../../kit/shared/rooms'
import type { HoldSay } from '../../kit/shared/hold'
import { endsEvenly, holdAlarm, parseHold, said, settle, type Clocked, type Players } from '../hold'
import { GroupReporter } from '../group'
import {
  ELSEWHERE, SNAP_EVERY, snapshot,
  type ClientMsg, type RoomInfo, type RoomStatus, type Seat, type ServerMsg,
} from '../../apps/fabricman/src/net/protocol'

interface SeatRec {
  clientId: string
  name: string
  ws: WebSocket | null
  goneAt: number | null
}

const TICK_MS = STEP * 1000
const MAX_MSG = 512 // bytes
const MSG_RATE = 40 // messages per second per socket, bursts allowed up to this

export class FabricRoom extends DurableObject<Env> {
  private group = new GroupReporter('fabricman')
  private code = ''
  private seats: [SeatRec | null, SeatRec | null] = [null, null]
  private status: RoomStatus = 'waiting'
  private tally: [number, number, number] = [0, 0, 0]
  private rematch: [boolean, boolean] = [false, false]
  private penalty: number = PENALTIES[1]
  private difficulty: Difficulty = 'relaxed'
  private still: Clocked = { hold: null, ask: null, turnDeadline: null }
  private result: RoomInfo['result']
  private game: Game | null = null
  private tick = 0
  private t0 = 0
  private acks = [0, 0]
  private events: GameEvent[] = []
  private loop: ReturnType<typeof setInterval> | null = null
  private sockets = new Map<WebSocket, { seat: Seat | null; tokens: number; at: number }>()

  async fetch(request: Request): Promise<Response> {
    const code = normalizeCode(new URL(request.url).pathname.split('/').pop() ?? '')
    if (!code) return new Response('Bad room code', { status: 404 })
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('Expected a WebSocket', { status: 426 })
    this.code = code
    if (this.sockets.size >= 6) return new Response('Room busy', { status: 429 })

    const [client, server] = Object.values(new WebSocketPair())
    server.accept()
    this.sockets.set(server, { seat: null, tokens: MSG_RATE, at: Date.now() })
    server.addEventListener('message', (e) => this.onMessage(server, e.data))
    server.addEventListener('close', () => this.onClose(server))
    server.addEventListener('error', () => this.onClose(server))
    return new Response(null, { status: 101, webSocket: client })
  }

  // ---------- messages ----------

  private onMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    const meta = this.sockets.get(ws)
    if (!meta || typeof raw !== 'string' || raw.length > MAX_MSG) return
    const now = Date.now()
    meta.tokens = Math.min(MSG_RATE, meta.tokens + ((now - meta.at) / 1000) * MSG_RATE)
    meta.at = now
    if (meta.tokens < 1) return
    meta.tokens--

    let msg: ClientMsg
    try {
      msg = JSON.parse(raw)
    } catch {
      return
    }
    const seat = meta.seat
    switch (msg?.t) {
      case 'hello':
        if (seat === null && typeof msg.clientId === 'string' && msg.clientId.length >= 1 && msg.clientId.length <= 64 && typeof msg.name === 'string') this.hello(ws, msg)
        return
      case 'ping':
        if (typeof msg.at === 'number') this.send(ws, { t: 'pong', at: msg.at, tick: this.tick })
        return
      case 'dir':
        if (seat === null || this.status !== 'playing' || !this.game || this.still.hold) return
        if (![0, 1, 2, 3].includes(msg.d) || !Number.isInteger(msg.seq)) return
        this.game.steer(msg.d as Dir, seat)
        this.acks[seat] = Math.max(this.acks[seat], msg.seq)
        return
      case 'rematch':
        if (seat === null || this.status !== 'over') return
        this.rematch[seat] = true
        if (this.rematch[0] && this.rematch[1] && this.bothConnected()) this.startRound()
        else this.broadcastRoom()
        return
      case 'hold': {
        const m = parseHold(msg as unknown as Record<string, unknown>)
        if (seat !== null && m) this.holdSaid(seat, m.say)
        return
      }
      case 'leave':
        if (seat !== null) this.leave(seat)
        return
    }
  }

  private hello(ws: WebSocket, msg: Extract<ClientMsg, { t: 'hello' }>) {
    const meta = this.sockets.get(ws)!
    if (this.status === 'over' && !this.seats.some((s) => s?.ws)) {
      // friends back from another game: clear away the old round
      this.status = 'waiting'
      this.game = null
      this.result = undefined
    }
    let found = this.seats.findIndex((s) => s?.clientId === msg.clientId)
    if (found < 0) {
      found = this.seats.findIndex((s) => s === null || (!s.ws && this.status !== 'playing')) // empty, or its owner wandered off
      if (found < 0) {
        this.send(ws, { t: 'error', code: 'full', message: 'This room already has two players' })
        ws.close(1000, 'Room full')
        return
      }
      const fresh = !this.seats[0] && !this.seats[1]
      if (fresh) {
        // the creator picks the rules
        if (PENALTIES.includes(msg.penalty as (typeof PENALTIES)[number])) this.penalty = msg.penalty!
        if (msg.difficulty === 'relaxed' || msg.difficulty === 'classic') this.difficulty = msg.difficulty
      }
      this.seats[found as Seat] = { clientId: msg.clientId, name: '', ws: null, goneAt: null }
      if (this.status === 'over') this.status = 'waiting' // someone new: a fresh start
      this.tally = [0, 0, 0] // a new pairing starts a fresh score
      this.result = undefined
    }
    const seat = found as Seat
    const rec = this.seats[seat]!
    if (rec.ws && rec.ws !== ws) {
      // the same player on a second tab: the newest wins
      const old = rec.ws
      this.sockets.get(old)!.seat = null
      old.close(1000, ELSEWHERE)
    }
    rec.name = cleanName(msg.name.slice(0, 64)) || 'Friend'
    rec.ws = ws
    rec.goneAt = null
    meta.seat = seat

    if (this.status === 'waiting' && this.bothConnected()) this.startRound()
    else {
      this.broadcastRoom()
      if (this.status === 'playing') this.startLoop()
      if (this.game) this.send(ws, { t: 's', snap: snapshot(this.game, this.tick, this.acks, []) })
    }
  }

  private onClose(ws: WebSocket) {
    const meta = this.sockets.get(ws)
    if (!meta) return
    this.sockets.delete(ws)
    const seat = meta.seat
    if (seat === null) return
    const rec = this.seats[seat]
    if (!rec || rec.ws !== ws) return
    rec.ws = null
    if (this.status === 'playing') {
      rec.goneAt = Date.now()
      if (!this.seats.some((s) => s?.ws)) this.stopLoop() // nobody to play to: it picks up when someone returns
    } else if (this.status === 'waiting') {
      this.seats[seat] = null // nothing started yet: free the seat
    }
    this.broadcastRoom()
  }

  private players(): Players {
    return { playing: this.status === 'playing', friends: true, active: [0, 1], gone: (s) => this.seats[s]?.goneAt ?? null }
  }

  private holdSaid(seat: Seat, say: HoldSay) {
    if (said(this.still, this.players(), seat, say, Date.now()) === 'end') this.finish(null, 'stopped')
    else this.broadcastRoom()
  }

  private leave(seat: Seat) {
    if (endsEvenly(this.still, this.players(), seat)) this.finish(null, 'stopped')
    if (this.status === 'playing') this.finish(seat === 0 ? 1 : 0, 'forfeit')
    const rec = this.seats[seat]
    this.seats[seat] = null
    this.rematch = [false, false]
    if (!this.seats.some((s) => s?.ws)) this.status = 'waiting' // otherwise the one who stayed sees the result
    if (rec?.ws) {
      this.sockets.get(rec.ws)!.seat = null
      rec.ws.close(1000, 'Left')
    }
    this.broadcastRoom()
  }

  // ---------- rounds ----------

  private startRound() {
    const g = new Game()
    g.mode = 'versus'
    g.penalty = this.penalty
    g.difficulty = this.difficulty
    g.start()
    this.game = g
    this.events = g.drain()
    this.acks = [0, 0]
    this.status = 'playing'
    this.rematch = [false, false]
    this.broadcastRoom()
    this.startLoop()
    this.broadcastSnap()
  }

  private finish(winner: Seat | null, reason: 'score' | 'forfeit' | 'stopped') {
    this.status = 'over'
    this.result = { winner, reason }
    if (reason !== 'stopped') this.tally[winner === null ? 2 : winner]++
    if (winner !== null) this.group.won(this.seats[winner]?.clientId)
    this.rematch = [false, false]
    if (this.game) this.game.paused = false
    this.broadcastSnap()
    this.stopLoop()
    this.broadcastRoom()
  }

  private startLoop() {
    if (this.loop) return
    this.t0 = Date.now() - this.tick * TICK_MS
    this.loop = setInterval(() => this.step(), 8)
  }

  private stopLoop() {
    if (this.loop) clearInterval(this.loop)
    this.loop = null
  }

  private step() {
    const g = this.game
    if (!g || this.status !== 'playing') return this.stopLoop()
    const now = Date.now()
    const at = holdAlarm(this.still) // a break is over, or nobody answered
    if (at !== null && now >= at) this.broadcastRoom()
    let due = Math.floor((now - this.t0) / TICK_MS) - this.tick
    if (due > 6) {
      // we fell behind (a stall): skip ahead rather than fast-forward the game
      this.t0 += (due - 6) * TICK_MS
      due = 6
    }
    for (let i = 0; i < due; i++) {
      g.tick(STEP)
      this.tick++
      for (const e of g.drain()) {
        this.events.push(e)
        if (e.type === 'roundOver') return this.finish(e.winner as Seat | null, 'score')
      }
      if (this.tick % SNAP_EVERY === 0) this.broadcastSnap()
    }
  }

  // ---------- sending ----------

  private bothConnected() {
    return !!(this.seats[0]?.ws && this.seats[1]?.ws)
  }

  private info(): RoomInfo {
    return {
      code: this.code,
      status: this.status,
      seats: this.seats.map((s) => (s ? { name: s.name, connected: !!s.ws } : null)) as RoomInfo['seats'],
      tally: [...this.tally],
      rematch: [...this.rematch],
      penalty: this.penalty,
      difficulty: this.difficulty,
      result: this.result,
      hold: this.still.hold,
      ask: this.still.ask,
    }
  }

  private broadcastRoom() {
    settle(this.still, this.players(), Date.now())
    if (this.game && this.status === 'playing') this.game.paused = !!this.still.hold
    const room = this.info()
    this.group.sync(this.ctx, this.env, this.code, this.status === 'playing')
    for (const [ws, meta] of this.sockets) if (meta.seat !== null) this.send(ws, { t: 'room', room, you: meta.seat })
  }

  private broadcastSnap() {
    if (!this.game) return
    const msg = JSON.stringify({ t: 's', snap: snapshot(this.game, this.tick, this.acks, this.events) } satisfies ServerMsg)
    this.events = []
    for (const [ws, meta] of this.sockets) if (meta.seat !== null) this.sendRaw(ws, msg)
  }

  private send(ws: WebSocket, msg: ServerMsg) {
    this.sendRaw(ws, JSON.stringify(msg))
  }

  private sendRaw(ws: WebSocket, s: string) {
    try {
      ws.send(s)
    } catch {
      // closing socket
    }
  }
}
