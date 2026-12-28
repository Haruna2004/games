// The Ayo computer: looks ahead with alpha-beta, counting seeds.
import type { Level } from '@kit/lib/settings'
import type { Seat } from '../../../../kit/shared/table'
import { TO_WIN, movesOf, sow, type Action, type View } from '../../shared/game'

class OutOfTime extends Error {}
const WIN = 10_000

/** For the player to move: seeds taken, then a little for holding seeds and for their weak pits. */
function evaluate(pits: number[], mine: number, theirs: number, seat: Seat) {
  let v = (mine - theirs) * 10
  for (let i = 0; i < 6; i++) {
    const own = pits[seat * 6 + i]
    const foe = pits[(1 - seat) * 6 + i]
    v += (own > 11 ? 6 : 0) - (foe > 11 ? 6 : 0) + (foe === 1 || foe === 2 ? 2 : 0) - (own === 1 || own === 2 ? 2 : 0)
  }
  return v
}

function search(pits: number[], mine: number, theirs: number, seat: Seat, depth: number, alpha: number, beta: number, clock: { n: number; end: number }): number {
  if ((++clock.n & 1023) === 0 && performance.now() > clock.end) throw new OutOfTime()
  if (theirs >= TO_WIN) return -WIN - depth
  const moves = movesOf(pits, seat)
  if (!moves.length) {
    const own = pits.reduce((n, v, i) => n + (i < 6 === (seat === 0) ? v : -v), 0)
    return Math.sign(mine - theirs + own) * WIN
  }
  if (depth <= 0) return evaluate(pits, mine, theirs, seat)
  for (const { m } of moves.map((i) => ({ i, m: sow(pits, i) })).sort((a, b) => b.m.n - a.m.n)) {
    const v = -search(m.pits, theirs, mine + m.n, 1 - seat, depth - 1, -beta, -alpha, clock)
    if (v > alpha) alpha = v
    if (alpha >= beta) break
  }
  return alpha
}

const HOW: Record<Level, { depth: number; ms: number; noise: number; blunder: number }> = {
  easy: { depth: 1, ms: 100, noise: 12, blunder: 0.3 },
  medium: { depth: 4, ms: 400, noise: 3, blunder: 0 },
  hard: { depth: 30, ms: 900, noise: 0, blunder: 0 },
}

export function bestSow(v: View, level: Level, rand: () => number = Math.random, ms = HOW[level].ms): Action {
  const how = HOW[level]
  const seat = v.turn
  const moves = movesOf(v.pits, seat)
  if (moves.length === 1 || rand() < how.blunder) return { t: 'sow', i: moves[Math.floor(rand() * moves.length)] }
  const clock = { n: 0, end: performance.now() + ms }
  let scored = moves.map((i) => ({ i, v: 0, r: rand() })).sort((a, b) => a.r - b.r)
  try {
    for (let depth = 1; depth <= how.depth; depth++) {
      scored = scored
        .map((s) => {
          const m = sow(v.pits, s.i)
          return { ...s, v: -search(m.pits, v.stores[1 - seat], v.stores[seat] + m.n, 1 - seat, depth - 1, -Infinity, Infinity, clock) }
        })
        .sort((a, b) => b.v - a.v)
      if (Math.abs(scored[0].v) >= WIN) break
    }
  } catch (e) {
    if (!(e instanceof OutOfTime)) throw e
  }
  const good = scored.filter((s) => s.v >= scored[0].v - how.noise)
  return { t: 'sow', i: good[Math.floor(rand() * (how.noise ? good.length : 1))].i }
}
