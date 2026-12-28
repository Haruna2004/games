// When a game with friends stands still, and what gets it going again. Pure, and the same in every room.
import { ASK_MS, AWAY_MS, COUNT_MS, HOLD_SAYS, type HoldMsg, type HoldSay, type HoldState } from '../kit/shared/hold'

const LEAST_MS = 10_000 // nobody comes back to a turn that's about to run out

export interface Clocked extends HoldState {
  turnDeadline: number | null
}

export interface Players {
  playing: boolean
  friends: boolean // strangers can't hold each other up
  active: number[] // seats in the game
  gone: (seat: number) => number | null // since when
  carryOn?: boolean // plays on when someone drops
  noPause?: boolean
}

const thaw = (d: Clocked, now: number) => {
  if (d.hold && d.hold.left !== null) d.turnDeadline = now + Math.max(d.hold.left, LEAST_MS)
  d.hold = null
}

/** Call before every save: freezes or restarts the game to fit who is here. */
export function settle(d: Clocked, p: Players, now: number) {
  if (!p.playing || !p.friends) {
    d.hold = d.ask = null
    return
  }
  const { hold, ask } = d
  const away = p.active.filter((s) => p.gone(s)).sort((a, b) => p.gone(a)! - p.gone(b)!)
  if (hold?.why === 'pause' ? hold.goAt && now >= hold.goAt : hold && (!p.active.includes(hold.seat) || (hold.why === 'away') !== away.includes(hold.seat))) thaw(d, now)
  if (!d.hold && away.length && !p.carryOn) d.hold = { why: 'away', seat: away[0], at: p.gone(away[0])!, left: null }
  if (d.hold && d.turnDeadline !== null) {
    d.hold.left = Math.max(0, d.turnDeadline - now)
    d.turnDeadline = null
  }
  if (ask && (d.hold || now >= ask.at + ASK_MS || !p.active.includes(ask.from) || p.gone(ask.from))) d.ask = null
}

/** Out of time, so the others are asked. They get a full turn if the others wait. */
export function tooSlow(d: Clocked, seat: number, turnMs: number, now: number) {
  d.hold = { why: 'slow', seat, at: now, left: turnMs }
  d.turnDeadline = null
}

/** Someone out of time may still move: that settles it. Nobody else may while the game stands still. */
export function mayAct(d: Clocked, seat: number, turn: number) {
  if (!d.hold) return true
  if (d.hold.why !== 'slow' || seat !== turn || seat !== d.hold.seat) return false
  d.hold = null
  return true
}

/** What a player said. Gives back what the room itself has to do: end the game, or play on without `hold.seat`. */
export function said(d: Clocked, p: Players, seat: number, say: HoldSay, now: number): 'end' | 'skip' | 'wait' | null {
  if (!p.playing || !p.friends) return null
  const { hold, ask } = d
  const inGame = p.active.includes(seat)
  switch (say) {
    case 'ask':
      if (hold || p.noPause || !inGame) return null
      if (!ask) d.ask = { from: seat, at: now, no: [] }
      else if (ask.from !== seat) d.hold = { why: 'pause', seat: ask.from, at: now, left: null } // both want one
      return null
    case 'yes':
      if (ask && inGame && !hold && ask.from !== seat) d.hold = { why: 'pause', seat: ask.from, at: now, left: null }
      return null
    case 'no':
      if (!ask || !inGame) return null
      if (!ask.no.includes(seat)) ask.no.push(seat)
      if (ask.from === seat || p.active.every((s) => s === ask.from || p.gone(s) || ask.no.includes(s))) d.ask = null
      return null
    case 'resume':
      if (hold?.why !== 'pause' || hold.goAt) return null
      hold.goAt = !p.carryOn && p.active.some((s) => p.gone(s)) ? now : now + COUNT_MS
      return null
    case 'wait':
      if (hold?.why !== 'slow' || hold.seat === seat) return null
      thaw(d, now)
      return 'wait'
    case 'end':
    case 'skip':
      if (!hold || hold.why === 'pause' || hold.seat === seat || now < hold.at + AWAY_MS * (hold.why === 'away' ? 0.8 : 0)) return null
      return say === 'end' ? 'end' : p.active.length > 2 ? 'skip' : null
  }
}

/** Walking away from someone who isn't there is no loss. */
export const endsEvenly = (d: Clocked, p: Players, seat: number) => p.playing && p.friends && !!d.hold && d.hold.why !== 'pause' && d.hold.seat !== seat && p.active.length === 2 && p.active.includes(seat)

/** The next time the clock has something to do here. */
export function holdAlarm(d: Clocked): number | null {
  return d.hold ? (d.hold.goAt ?? null) : d.ask ? d.ask.at + ASK_MS : null
}

export const sooner = (a: number | null, b: number | null) => (a === null ? b : b === null ? a : Math.min(a, b))

export const parseHold = (o: Record<string, unknown>): HoldMsg | null => (HOLD_SAYS.includes(o.say as HoldSay) ? { t: 'hold', say: o.say as HoldSay } : null)
