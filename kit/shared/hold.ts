// A game with friends can stand still: someone is away, out of time, or asked for a break.
// Nobody loses for it. What happens next is up to the people still there.
export const AWAY_MS = 8000 // a dropped player has this long to come back before the others are asked
export const ASK_MS = 30_000 // an unanswered request for a break goes away
export const COUNT_MS = 3000 // 3, 2, 1 after a break
export const WAIT_MS = 60_000 // "Keep waiting" hides the question this long

export interface Hold {
  why: 'away' | 'slow' | 'pause'
  seat: number // who is away or out of time, or who asked for the break
  at: number // epoch ms it began
  left: number | null // what the turn clock still had
  goAt?: number // after a break: when play starts again
}

export interface Ask {
  from: number
  at: number
  no: number[] // seats that said not now
}

export const HOLD_SAYS = ['ask', 'yes', 'no', 'resume', 'wait', 'end', 'skip'] as const
export type HoldSay = (typeof HOLD_SAYS)[number]
export type HoldMsg = { t: 'hold'; say: HoldSay }

/** In every room's public state. */
export interface HoldState {
  hold: Hold | null
  ask: Ask | null
}
