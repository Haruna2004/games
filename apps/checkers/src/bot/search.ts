// The checkers computer: alpha-beta, one hop at a time. A jump in progress keeps the same player on the move.
import type { Level } from '@kit/lib/settings'
import { hop, hops, isJump, type Hop, type Position } from '../../shared/game'

const WIN = 100_000
class OutOfTime extends Error {}

/** For the side to move, in hundredths of a man. */
export function evaluate(p: Position): number {
  let score = 0
  let mine = 0
  let theirs = 0
  for (let i = 0; i < 64; i++) {
    const v = p.board[i]
    if (!v) continue
    const side = v > 0 ? 1 : -1
    const r = side === 1 ? 7 - (i >> 3) : i >> 3 // rows from home
    const c = i & 7
    const centre = c > 1 && c < 6 ? 4 : 0
    const worth = v * side === 2 ? 165 + centre + (r > 1 && r < 6 ? 6 : 0) : 100 + r * 3 + centre + (r === 0 ? 9 : 0)
    score += side * worth
    if (side === p.side) mine++
    else theirs++
  }
  score *= p.side
  // when ahead, swapping men off is good
  return score + (mine === theirs ? 0 : Math.sign(mine - theirs) * (24 - mine - theirs) * 2)
}

function search(p: Position, depth: number, alpha: number, beta: number, ply: number, clock: { n: number; end: number }): number {
  if ((++clock.n & 511) === 0 && performance.now() > clock.end) throw new OutOfTime()
  const moves = hops(p)
  if (!moves.length) return ply - WIN
  // never stop in the middle of an exchange
  if (depth <= 0 && !isJump(moves[0])) return evaluate(p)
  let best = -Infinity
  for (const m of moves) {
    const next = hop(p, m)
    const v = next.side === p.side ? search(next, depth, alpha, beta, ply + 1, clock) : -search(next, depth - 1, -beta, -alpha, ply + 1, clock)
    if (v > best) best = v
    if (v > alpha) alpha = v
    if (alpha >= beta) break
  }
  return best
}

export interface Strength {
  depth: number
  ms: number
  noise: number // how far below the best it may stray
  blunder: number // chance of not looking at all
}
export const STRENGTH: Record<Level, Strength> = {
  easy: { depth: 1, ms: 200, noise: 30, blunder: 0.25 },
  medium: { depth: 4, ms: 500, noise: 6, blunder: 0 },
  hard: { depth: 30, ms: 1000, noise: 0, blunder: 0 },
}

export function bestHop(p: Position, level: Level, rand: () => number = Math.random, how = STRENGTH[level]): Hop {
  const moves = hops(p)
  if (moves.length === 1 || rand() < how.blunder) return moves[Math.floor(rand() * moves.length)]
  const clock = { n: 0, end: performance.now() + how.ms }
  let scored = moves.map((m) => ({ m, v: 0, r: rand() })).sort((a, b) => a.r - b.r)
  try {
    for (let depth = 1; depth <= how.depth; depth++) {
      const next = scored.map((s) => {
        const q = hop(p, s.m)
        const v = q.side === p.side ? search(q, depth, -Infinity, Infinity, 1, clock) : -search(q, depth - 1, -Infinity, Infinity, 1, clock)
        return { ...s, v }
      })
      scored = next.sort((a, b) => b.v - a.v)
      if (Math.abs(scored[0].v) > WIN - 200) break
    }
  } catch (e) {
    if (!(e instanceof OutOfTime)) throw e
  }
  const good = scored.filter((s) => s.v >= scored[0].v - how.noise)
  return good[how.noise ? Math.floor(rand() * good.length) : 0].m
}
