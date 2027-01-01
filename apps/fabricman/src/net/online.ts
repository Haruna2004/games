// The browser side of an online room. The server runs the real game; here we
//  - predict our own hero a few steps ahead so swipes feel instant, and quietly correct it
//    whenever a snapshot says otherwise,
//  - draw the rival and the moths a little in the past, smoothly between snapshots,
//  - keep a local Game (`view`) the renderer can draw like any other game.
import { Game, STEP, type GameEvent } from '../game/game'
import { level } from '../game/levels'
import type { HoldSay } from '../../../../kit/shared/hold'
import type { Dir } from '../game/maze'
import {
  ELSEWHERE, ROOM_PATH, applyHero, applyState,
  type ClientMsg, type RoomInfo, type Seat, type ServerMsg, type Snap,
} from './protocol'

const TICK_MS = STEP * 1000
const INTERP_TICKS = 5 // draw others this far behind the newest snapshot we could have (~85 ms)
const LEAD_TICKS = 1 // predict a little extra so swipes reach the server on time
const SNAP_KEEP = 40
const PING_MS = 2000
// Testing aid: ?lag=150 adds that many ms of round trip (half each way) to this browser only.
const FAKE_LAG = Math.max(0, Number(new URLSearchParams(location.search).get('lag')) || 0) / 2
const later = (f: () => void) => (FAKE_LAG ? setTimeout(f, FAKE_LAG) : f())

export type NetStatus = 'connecting' | 'open' | 'closed'

export interface OnlineHooks {
  room(room: RoomInfo): void
  event(e: GameEvent, mine: boolean): void
  error(code: string, message: string): void
  status(s: NetStatus): void
}

interface Input {
  seq: number
  d: Dir
  tick: number
}

export class Online {
  readonly code: string
  private who: { clientId: string; name: string }
  private rules: { penalty: number; difficulty: 'relaxed' | 'classic' }
  private hooks: OnlineHooks
  /** What the renderer draws. */
  readonly view = new Game()
  /** Our predicted copy of the game: only our own hero moves here. */
  private sim = new Game()
  /** Your seat. While watching, the first one: nobody's hero is predicted. */
  you: Seat = 0
  watching = false
  watch: number | undefined // your number in the line
  room: RoomInfo | null = null
  status: NetStatus = 'connecting'

  private ws: WebSocket | null = null
  private snaps: { s: Snap; at: number }[] = []
  private latest: Snap | null = null
  private inputs: Input[] = []
  private seq = 0
  private tick = 0 // our predicted tick
  private prev = { x: 0, y: 0 } // own hero before the last predicted step
  private err = { x: 0, y: 0 } // visual correction still being eased out
  private off: number | null = null // server time minus local time, in ms
  private oneWay = 60 // ms, half the measured round trip
  private pinger: ReturnType<typeof setInterval> | null = null
  private retry: ReturnType<typeof setTimeout> | null = null
  private closed = false
  private tries = 0

  constructor(
    code: string,
    who: { clientId: string; name: string },
    rules: { penalty: number; difficulty: 'relaxed' | 'classic' },
    hooks: OnlineHooks,
  ) {
    this.code = code
    this.who = who
    this.rules = rules
    this.hooks = hooks
    for (const g of [this.view, this.sim]) {
      g.mode = 'versus'
      g.start()
      g.drain()
      g.phase = 'title' // nothing moves until the first snapshot
    }
    this.connect()
  }

  // ---------- connection ----------

  private connect() {
    if (this.closed) return
    this.setStatus('connecting')
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:'
    const ws = new WebSocket(`${proto}//${location.host}${ROOM_PATH}${this.code}`)
    this.ws = ws
    ws.onopen = () => {
      this.tries = 0
      this.setStatus('open')
      this.send({ t: 'hello', ...this.who, ...this.rules })
      this.ping()
      this.pinger = setInterval(() => this.ping(), PING_MS)
    }
    ws.onmessage = (e) => later(() => this.onMessage(e.data))
    ws.onclose = (e) => {
      if (this.pinger) clearInterval(this.pinger)
      this.pinger = null
      if (this.ws !== ws) return
      this.ws = null
      if (e.reason === ELSEWHERE) {
        // the same player opened it in another tab: don't fight over the seat
        this.close(false)
        return this.hooks.error('elsewhere', 'You opened this game in another tab.')
      }
      this.setStatus('closed')
      if (!this.closed) this.retry = setTimeout(() => this.connect(), Math.min(4000, 500 * 2 ** this.tries++))
    }
  }

  /** Try again now (the page came back to the foreground, the network returned). */
  reconnectNow() {
    if (this.closed || this.ws) return
    if (this.retry) clearTimeout(this.retry)
    this.connect()
  }

  close(leave: boolean) {
    if (leave) this.send({ t: 'leave' })
    this.closed = true
    if (this.retry) clearTimeout(this.retry)
    if (this.pinger) clearInterval(this.pinger)
    this.ws?.close()
    this.ws = null
  }

  private setStatus(s: NetStatus) {
    this.status = s
    this.hooks.status(s)
  }

  private send(m: ClientMsg) {
    const ws = this.ws
    const s = JSON.stringify(m)
    later(() => {
      if (ws?.readyState === WebSocket.OPEN) ws.send(s)
    })
  }

  private ping() {
    this.send({ t: 'ping', at: performance.now() })
  }

  private onMessage(raw: string) {
    let m: ServerMsg
    try {
      m = JSON.parse(raw)
    } catch {
      return
    }
    switch (m.t) {
      case 'room': {
        const you = m.you ?? 0
        const seatChanged = you !== this.you || this.watching !== (m.you === null)
        this.you = you
        this.watching = m.you === null
        this.watch = m.watch
        this.room = m.room
        this.view.redSeat = this.sim.redSeat = you
        if (seatChanged) this.inputs = []
        this.hooks.room(m.room)
        break
      }
      case 'pong': {
        const rtt = performance.now() - m.at
        this.oneWay = this.oneWay * 0.7 + (rtt / 2) * 0.3
        break
      }
      case 's':
        this.onSnap(m.snap)
        break
      case 'error':
        this.hooks.error(m.code, m.message)
        if (m.code === 'full') this.close(false)
        break
    }
  }

  // ---------- actions ----------

  steer(d: Dir) {
    const p = this.sim.players[this.you]
    if (this.watching || !p || !this.sim.alive(p) || this.room?.hold) return
    p.hero.want = d
    this.inputs.push({ seq: ++this.seq, d, tick: this.tick + 1 })
    this.send({ t: 'dir', d, seq: this.seq })
  }

  hold(say: HoldSay) {
    this.send({ t: 'hold', say })
  }

  rematch() {
    this.send({ t: 'rematch' })
  }

  // ---------- clock ----------

  private serverTick(now = performance.now()) {
    return this.off === null ? 0 : (now + this.off) / TICK_MS
  }

  // ---------- snapshots ----------

  private onSnap(s: Snap) {
    const now = performance.now()
    // a newer round restarts the clock less than our window: forget old snapshots
    if (this.latest && s.tick < this.latest.tick) this.snaps = []
    // estimate server time: snapshots that arrive late only pull the estimate down slowly
    const cand = s.tick * TICK_MS + this.oneWay - now
    if (this.off === null || Math.abs(cand - this.off) > 400) this.off = cand
    else this.off = Math.max(cand, this.off - 1.5)

    this.snaps.push({ s, at: now })
    if (this.snaps.length > SNAP_KEEP) this.snaps.shift()
    this.latest = s

    const first = this.sim.phase === 'title'
    applyState(this.sim, s)
    this.sim.spec = level(1, this.room?.difficulty ?? 'relaxed')
    for (const e of s.ev) {
      // our own pellets already clicked when we predicted them
      const mine = !this.watching && 'who' in e && e.who === this.you
      if (e.type === 'pellet' && mine) continue
      this.hooks.event(e, mine)
    }
    this.reconcile(s, first)
  }

  /** Reset our hero to the server's word, then replay the swipes it hasn't seen yet. */
  private reconcile(s: Snap, first: boolean) {
    const me = s.heroes[this.you]
    if (!me) return
    if (this.watching) {
      applyHero(this.sim, this.you, me)
      this.tick = s.tick
      return
    }
    const ack = me[13]
    this.inputs = this.inputs.filter((i) => i.seq > ack)
    if (this.room?.hold) {
      // standing still: nothing to predict
      applyHero(this.sim, this.you, me)
      const { x, y } = this.sim.players[this.you].hero
      this.prev = { x, y }
      this.err = { x: 0, y: 0 }
      this.inputs = []
      this.tick = s.tick
      return
    }
    const before = { ...this.drawn() }

    const target = Math.floor(this.serverTick() + this.oneWay / TICK_MS + LEAD_TICKS)
    if (first || this.tick < s.tick || this.tick - target > 30 || target - this.tick > 30) this.tick = Math.max(s.tick, target)

    applyHero(this.sim, this.you, me)
    const h = this.sim.players[this.you].hero
    let t = s.tick
    for (const i of this.inputs) if (i.tick <= t) h.want = i.d
    while (t < this.tick) {
      t++
      for (const i of this.inputs) if (i.tick === t) h.want = i.d
      this.prev = { x: h.x, y: h.y }
      this.sim.predictStep(this.you)
    }
    if (first) this.prev = { x: h.x, y: h.y }

    // ease small corrections out over a few frames instead of popping
    const after = this.drawn()
    const dx = before.x - after.x
    const dy = before.y - after.y
    if (!first && Math.abs(dx) < 1.5 && Math.abs(dy) < 1.5) {
      this.err.x += dx
      this.err.y += dy
    } else this.err = { x: 0, y: 0 }
  }

  private frac = 0
  private drawn() {
    const h = this.sim.players[this.you].hero
    const wrap = Math.abs(h.x - this.prev.x) > 2
    const x = wrap ? h.x : this.prev.x + (h.x - this.prev.x) * this.frac
    const y = this.prev.y + (h.y - this.prev.y) * this.frac
    return { x: x + this.err.x, y: y + this.err.y }
  }

  // ---------- every frame ----------

  /** Advance prediction to now and fill `view` for the renderer. Draw it with alpha 1. */
  frame(dt: number) {
    const now = performance.now()
    const s = this.latest
    const v = this.view
    v.clock += dt
    if (!s) return

    // our hero: step forward to the predicted tick
    const exact = this.serverTick(now) + this.oneWay / TICK_MS + LEAD_TICKS
    const target = Math.floor(exact)
    const h = this.sim.players[this.you].hero
    if (target - this.tick > 30) this.tick = target - 1 // came back from the background
    while (this.tick < target && !this.room?.hold && !this.watching) {
      this.tick++
      for (const i of this.inputs) if (i.tick === this.tick) h.want = i.d
      this.prev = { x: h.x, y: h.y }
      const ate = this.sim.predictStep(this.you)
      if (ate !== null) this.hooks.event({ type: 'pellet', x: Math.round(h.x), y: Math.round(h.y), who: this.you }, true)
    }
    this.frac = Math.min(1, Math.max(0, exact - target))
    const k = Math.pow(0.0001, dt) // corrections fade by ~90% in a quarter second
    this.err.x *= k
    this.err.y *= k

    // everything but our hero's position comes from the newest snapshot
    applyState(v, s)
    v.spec = this.sim.spec
    v.present.set(this.sim.present) // includes the stitches we've just nibbled
    v.left = this.sim.left

    // others, drawn a little in the past between two snapshots. Snapshots reach us a one-way
    // trip late, so aim behind that too.
    const rt = this.serverTick(now) - this.oneWay / TICK_MS - INTERP_TICKS
    const last = this.snaps[this.snaps.length - 1]
    let a = rt >= last.s.tick ? last : this.snaps[0]
    let b = a
    for (let i = 0; i < this.snaps.length - 1; i++) {
      if (this.snaps[i].s.tick <= rt && this.snaps[i + 1].s.tick >= rt) {
        a = this.snaps[i]
        b = this.snaps[i + 1]
        break
      }
    }
    const span = b.s.tick - a.s.tick
    const f = span > 0 ? Math.min(1, Math.max(0, (rt - a.s.tick) / span)) : 1
    const lerp = (p: number, q: number, wrapX = false) => (wrapX && Math.abs(q - p) > 2 ? q : p + (q - p) * f)

    v.moths.forEach((m, i) => {
      const ma = a.s.moths[i]
      const mb = b.s.moths[i]
      if (!ma || !mb) return
      m.x = m.px = lerp(ma[0], mb[0], true)
      m.y = m.py = lerp(ma[1], mb[1])
      m.t = lerp(ma[5], mb[5])
    })
    v.players.forEach((p, i) => {
      const hero = p.hero
      if (i === this.you && !this.watching && this.sim.alive(this.sim.players[i]) && s.phase === 2) {
        const d = this.drawn()
        hero.x = hero.px = d.x
        hero.y = hero.py = d.y
        const sh = this.sim.players[i].hero
        hero.dir = sh.dir
        hero.moving = sh.moving
        hero.walk = sh.walk
        return
      }
      // the rival (and ourselves while unravelling or between rounds)
      const ha = a.s.heroes[i]
      const own = i === this.you && !this.watching
      const hb = (own ? s : b.s).heroes[i]
      if (!ha || !hb) return
      const src = own ? { x: hb[0], y: hb[1] } : { x: lerp(ha[0], hb[0], true), y: lerp(ha[1], hb[1]) }
      hero.x = hero.px = src.x
      hero.y = hero.py = src.y
      hero.dir = hb[2] as Dir
      hero.moving = hb[4] === 1
      hero.walk = lerp(ha[6], hb[6])
    })
  }
}
