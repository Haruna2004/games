import { Server, getServerByName, type Connection } from 'partyserver'
import type { OnlineGameId } from '../kit/shared/games'
import { GROUP_MAX, type GroupServerMsg, type Place } from '../kit/shared/group'
import { cleanName, normalizeCode, randomCode } from '../kit/shared/rooms'
import { arrive, freshGroup, join, keepFor, parseGroupMsg, pick, publicGroup, remove, report, type GroupData, type Places } from './groupRules'
import { MAX_MSG_BYTES, byteSize, check, createLimiter, type Limiter } from './limits'

const MAX_CONNECTIONS = GROUP_MAX * 3 // everyone, plus old pages still closing

type ConnState = { id: number; at: Place; since: number }

// One Durable Object per group code. It never sees a card or a move: it only keeps friends
// together while they go from game to game, and counts who has won.
export class Group extends Server<Env> {
  static options = { hibernate: true }

  data!: GroupData
  limiters = new Map<string, Limiter>() // best effort: lost on hibernation

  async onStart() {
    this.data = (await this.ctx.storage.get<GroupData>('data')) ?? freshGroup(Date.now())
    if ((this.data.game as string | null) === 'patchwords') this.data.game = 'scribble' // renamed; groups live a day or so
  }

  onConnect(conn: Connection<ConnState>) {
    if (!normalizeCode(this.name)) return conn.close(1008, 'Invalid code')
    if ([...this.getConnections()].length > MAX_CONNECTIONS) conn.close(1008, 'Group busy')
  }

  async onMessage(conn: Connection<ConnState>, raw: string | ArrayBuffer | ArrayBufferView) {
    const now = Date.now()
    let limiter = this.limiters.get(conn.id)
    if (!limiter) this.limiters.set(conn.id, (limiter = createLimiter(now)))
    const msg = byteSize(raw) > MAX_MSG_BYTES ? null : parseGroupMsg(typeof raw === 'string' ? raw : new TextDecoder().decode(raw))
    const verdict = check(limiter, msg?.t ?? '', now)
    if (verdict === 'abuse') return conn.close(1008, 'Too many messages')
    if (verdict === 'drop' || !msg) return

    if (msg.t === 'hello') {
      if (this.data.moved) {
        const known = this.data.members.some((m) => m.clientId === msg.clientId)
        this.send(conn, known ? { t: 'moved', code: this.data.moved } : { t: 'error', code: 'gone', message: 'That link no longer works' })
        return conn.close(1000, 'Moved')
      }
      const others = this.places(conn.id)
      const member = join(this.data, msg.clientId, msg.name, others)
      if (!member) {
        this.send(conn, { t: 'error', code: 'full', message: 'This group is full' })
        return conn.close(1000, 'Group full')
      }
      conn.setState({ id: member.id, at: msg.at, since: now })
      arrive(this.data, msg.at, others, now)
      return this.commit()
    }

    const member = this.data.members.find((m) => m.id === conn.state?.id)
    if (!member || this.data.moved) return
    switch (msg.t) {
      case 'pick': {
        const ok = pick(this.data, msg.game, this.places(), now)
        await this.commit()
        if (ok) for (const c of this.getConnections()) this.send(c, { t: 'go', game: msg.game })
        return
      }
      case 'rename':
        member.name = cleanName(msg.name) || member.name
        return this.commit()
      case 'title':
        this.data.title = msg.title
        return this.commit()
      case 'remove':
        if (remove(this.data, member.id, msg.id, this.places())) await this.move()
        return
      case 'leave':
        this.data.members = this.data.members.filter((m) => m !== member)
        for (const c of this.getConnections<ConnState>()) if (c.state?.id === member.id) c.close(1000, 'Left')
        return this.commit()
    }
  }

  async onClose(conn: Connection) {
    this.limiters.delete(conn.id)
    await this.commit(conn.id)
  }

  async onAlarm() {
    if (this.places().size) return
    await this.ctx.storage.deleteAll()
    this.data = freshGroup(Date.now())
  }

  /** Called by game rooms (Worker only: not reachable over HTTP). */
  async report(game: OnlineGameId, playing: boolean, winner: string | null) {
    if (this.data.moved) return
    report(this.data, game, playing, winner)
    await this.commit()
  }

  /** Same friends, new code. The old one tells members where to go, and strangers nothing. */
  async move() {
    const code = randomCode()
    await (await getServerByName(this.env.Group, code)).adopt(this.data)
    this.data.moved = code
    await this.ctx.storage.put('data', this.data)
    await this.ctx.storage.setAlarm(Date.now() + keepFor(this.data))
    const known = new Set(this.data.members.map((m) => m.id))
    for (const c of this.getConnections<ConnState>()) {
      if (c.state) this.send(c, known.has(c.state.id) ? { t: 'moved', code } : { t: 'error', code: 'gone', message: 'You were taken out of this group' })
      c.close(1000, 'Moved')
    }
  }

  /** Called by the group's old code (Worker only). */
  async adopt(data: GroupData) {
    this.data = { ...data, game: null, playing: false }
    await this.commit()
  }

  /** For your list of groups (Worker only). Says nothing unless you're in it. */
  peek(clientId: string): { moved: string } | { title: string; others: string[]; here: number; game: OnlineGameId | null } | null {
    const d = this.data
    if (!d.members.some((m) => m.clientId === clientId)) return null
    if (d.moved) return { moved: d.moved }
    const places = this.places()
    const now = d.game && [...places.values()].includes(d.game) ? d.game : null
    return { title: d.title ?? '', others: d.members.filter((m) => m.clientId !== clientId).map((m) => m.name), here: places.size, game: now }
  }

  /** Connected members. Someone mid-navigation has two sockets: the newest page wins. */
  places(exceptId?: string): Places {
    const conns = [...this.getConnections<ConnState>()].filter((c) => c.id !== exceptId && c.state)
    conns.sort((a, b) => a.state!.since - b.state!.since)
    const known = new Set(this.data.members.map((m) => m.id))
    return new Map(conns.filter((c) => known.has(c.state!.id)).map((c) => [c.state!.id, c.state!.at]))
  }

  async commit(closingId?: string) {
    if (this.data.moved) return
    this.data.lastActive = Date.now()
    const places = this.places(closingId)
    await this.ctx.storage.put('data', this.data)
    if (places.size) await this.ctx.storage.deleteAlarm()
    else await this.ctx.storage.setAlarm(Date.now() + keepFor(this.data))
    const group = publicGroup(this.name, this.data, places)
    for (const c of this.getConnections<ConnState>())
      if (c.id !== closingId && c.state) this.send(c, { t: 'state', group, you: c.state.id })
  }

  send(conn: Connection, msg: GroupServerMsg) {
    conn.send(JSON.stringify(msg))
  }
}

/** Lets a friend room tell its group when rounds start and end. Never holds up the game. */
export class GroupReporter {
  private told: boolean | null = null
  private winner: string | null = null
  private game: OnlineGameId

  constructor(game: OnlineGameId) {
    this.game = game
  }

  won(clientId: string | undefined) {
    this.winner = clientId ?? null
  }

  sync(ctx: DurableObjectState, env: Env, code: string, playing: boolean) {
    if (playing === this.told && !this.winner) return
    const winner = this.winner
    this.told = playing
    this.winner = null
    ctx.waitUntil(
      getServerByName(env.Group, code)
        .then((g) => g.report(this.game, playing, winner))
        .catch((e: unknown) => console.error('group report failed', e)),
    )
  }
}
