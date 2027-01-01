import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Connection } from 'partyserver'
import { WATCH_MAX, WATCH_SEAT, placeInLine } from '../kit/shared/watch'
import type { RoomChat } from './chat'
import { IDLE_MS, Line, SEAT_GRACE_MS, enter, whoGoes, type LineState, type Seats } from './queue'

/** A room with fake sockets. People are their own client ids. */
function room(cap: number, names: Seats['names'] = null) {
  const per = <T,>(v: T): T[] => Array.from({ length: cap }, () => v)
  const conns = new Map<string, Connection<LineState>>()
  const data: Seats = { owners: per(null), status: 'waiting', game: null, ready: per(false), strikes: per(0), wins: per(0), dealAt: null, cap, names }
  const r = {
    data,
    rounds: [] as number[][],
    chat: {} as RoomChat,
    inGame: (s: number) => data.status === 'playing' && !!data.played?.includes(s),
    connected: () => data.owners.flatMap((o, i) => (o && o.goneSince === null ? [i] : [])),
    startRound(here: number[]) {
      r.rounds.push(here)
      data.played = here.slice()
      data.ready = per(false)
      data.dealAt = null
      data.status = 'playing'
      data.game = { result: null }
    },
    getConnections: <T,>() => conns.values() as unknown as Iterable<Connection<T>>,
    broadcast: () => {},
    commit: async () => line.admit(),
  }
  const line = new Line(r, 'whot')
  const arrive = (who: string) => {
    const c = { id: who, state: { seat: null } as LineState, setState: (s: LineState) => ((c as { state: LineState }).state = s) } as unknown as Connection<LineState>
    conns.set(who, c)
    const ok = line.enter(c, who, who)
    line.admit()
    return ok
  }
  const over = (winner: number | null) => {
    data.status = 'over'
    data.game = { result: { winner } }
    line.admit()
  }
  const again = (who: string) => {
    data.ready[conns.get(who)!.state!.seat!] = true
    line.admit()
  }
  const away = (who: string) => {
    const s = conns.get(who)!.state!.seat
    if (s === null) line.closed(conns.get(who)!, Date.now())
    else data.owners[s]!.goneSince = Date.now()
    conns.delete(who)
    line.admit()
  }
  return { ...r, data, line, arrive, over, again, away, start: () => r.startRound(r.connected()), at: () => data.owners.map((o) => o?.clientId), waiting: () => line.state().watchers.map((w) => w.name), state: (who: string) => conns.get(who)!.state! }
}

describe('the line for a seat', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())

  it('first come, first seated; the rest wait in order', () => {
    const r = room(2)
    for (const w of ['a', 'b', 'c', 'd']) r.arrive(w)
    expect(r.at()).toEqual(['a', 'b'])
    expect(r.waiting()).toEqual(['c', 'd'])
    expect(r.state('a')).toEqual({ seat: 0 })
    expect(r.state('d')).toEqual({ seat: null, watch: WATCH_SEAT + 1 })
  })

  it('the winner stays and the loser goes to the back, keeping their wins', () => {
    const r = room(2)
    for (const w of ['a', 'b', 'c', 'd']) r.arrive(w)
    r.data.wins = [0, 3]
    r.start()
    r.over(0)
    expect(r.line.state().out).toEqual([1])
    expect(r.at()).toEqual(['a', 'b']) // the result stays up until the winner is ready
    r.again('a')
    expect(r.at()).toEqual(['a', 'c'])
    expect(r.waiting()).toEqual(['d', 'b'])
    expect(r.state('b').seat).toBeNull()
    expect(r.data.status).toBe('playing')
    r.over(1)
    r.again('c')
    r.over(1)
    r.again('c')
    expect(r.at()).toEqual(['b', 'c'])
    expect(r.data.wins[0]).toBe(3)
  })

  it('with four seats, as many change as there are friends waiting, longest seated first', () => {
    const r = room(4)
    for (const w of ['a', 'b', 'c', 'd', 'e', 'f']) {
      r.arrive(w)
      vi.advanceTimersByTime(1000)
    }
    r.start()
    r.over(0)
    expect(r.line.state().out).toEqual([1, 2])
    r.again('a')
    expect(r.data.status).toBe('over') // d stays too, and hasn't said
    r.again('d')
    expect(r.at()).toEqual(['a', 'e', 'f', 'd'])
  })

  it('a winner who says nothing gives up the seat in the end', () => {
    const r = room(2)
    for (const w of ['a', 'b', 'c', 'd']) r.arrive(w)
    r.start()
    r.over(0)
    expect(r.data.dealAt).toBe(Date.now() + IDLE_MS)
    r.line.dealLate()
    expect(r.at().sort()).toEqual(['c', 'd'])
    expect(r.rounds.at(-1)).toEqual([0, 1])
  })

  it('someone who drops between rounds has a moment to come back', () => {
    const r = room(2)
    for (const w of ['a', 'b', 'c']) r.arrive(w)
    r.away('b')
    expect(r.at()).toEqual(['a', 'b'])
    expect(r.line.nextAt()).toBe(Date.now() + SEAT_GRACE_MS)
    vi.advanceTimersByTime(SEAT_GRACE_MS)
    r.line.admit()
    expect(r.at()).toEqual(['a', 'c'])
    expect(r.line.nextAt()).toBeNull()
  })

  it('a place in the line survives a short drop, and people who left are passed over', () => {
    const r = room(2)
    for (const w of ['a', 'b', 'c', 'd']) r.arrive(w)
    r.away('c')
    expect(r.waiting()).toEqual(['d'])
    r.arrive('c')
    expect(r.waiting()).toEqual(['c', 'd'])
  })

  it('without anyone waiting, everyone stays and has to want another', () => {
    const r = room(2)
    for (const w of ['a', 'b']) r.arrive(w)
    r.start()
    r.over(0)
    r.again('a')
    expect(r.data.status).toBe('over')
    r.again('b')
    expect(r.data.status).toBe('playing')
    expect(r.at()).toEqual(['a', 'b'])
  })

  it('matched strangers still play again, and nobody waits', () => {
    const r = room(2, ['X', 'Y'])
    for (const [i, c] of ['a', 'b'].entries()) r.data.owners[i] = { clientId: c, name: c, goneSince: null }
    r.start()
    r.over(0)
    r.data.ready = [true, true]
    r.line.admit()
    expect(r.data.status).toBe('playing')
  })

  it('a draw takes whoever sat longest, and never empties the table', () => {
    expect(whoGoes([0, 1], null, (s) => (s ? 1 : 2), 5)).toEqual([1])
    expect(whoGoes([0], null, () => 0, 5)).toEqual([])
  })

  it('has an end', () => {
    const line: Parameters<typeof enter>[0] = []
    for (let i = 0; i < WATCH_MAX; i++) expect(enter(line, { clientId: `${i}`, name: 'x' })).not.toBeNull()
    expect(enter(line, { clientId: 'late', name: 'x' })).toBeNull()
    expect(enter(line, { clientId: '3', name: 'y' })).toMatchObject({ name: 'y' })
  })

  it('says it in words', () => {
    expect([0, 1, 2, 3, 10, 11, 20].map(placeInLine)).toEqual(["You're next", '2nd in line', '3rd in line', '4th in line', '11th in line', '12th in line', '21st in line'])
  })
})
