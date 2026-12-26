// The chess computer: alpha-beta with quiet-position search and a small memory of positions.
import type { Level } from '@kit/lib/settings'
import { K, P, clonePosition, from, inCheck, legalMoves, make, promo, pseudoMoves, to, unmake, type Position, type Side } from '../../shared/engine'

const VALUE = [0, 100, 320, 330, 500, 900, 0]
// Michniewski's "simplified evaluation" square tables, from white's side
const rows = (s: string) => s.trim().split(/\s+/).map(Number)
const PST = [
  [],
  rows('0 0 0 0 0 0 0 0 50 50 50 50 50 50 50 50 10 10 20 30 30 20 10 10 5 5 10 25 25 10 5 5 0 0 0 20 20 0 0 0 5 -5 -10 0 0 -10 -5 5 5 10 10 -20 -20 10 10 5 0 0 0 0 0 0 0 0'),
  rows('-50 -40 -30 -30 -30 -30 -40 -50 -40 -20 0 0 0 0 -20 -40 -30 0 10 15 15 10 0 -30 -30 5 15 20 20 15 5 -30 -30 0 15 20 20 15 0 -30 -30 5 10 15 15 10 5 -30 -40 -20 0 5 5 0 -20 -40 -50 -40 -30 -30 -30 -30 -40 -50'),
  rows('-20 -10 -10 -10 -10 -10 -10 -20 -10 0 0 0 0 0 0 -10 -10 0 5 10 10 5 0 -10 -10 5 5 10 10 5 5 -10 -10 0 10 10 10 10 0 -10 -10 10 10 10 10 10 10 -10 -10 5 0 0 0 0 5 -10 -20 -10 -10 -10 -10 -10 -10 -20'),
  rows('0 0 0 0 0 0 0 0 5 10 10 10 10 10 10 5 -5 0 0 0 0 0 0 -5 -5 0 0 0 0 0 0 -5 -5 0 0 0 0 0 0 -5 -5 0 0 0 0 0 0 -5 -5 0 0 0 0 0 0 -5 0 0 0 5 5 0 0 0'),
  rows('-20 -10 -10 -5 -5 -10 -10 -20 -10 0 0 0 0 0 0 -10 -10 0 5 5 5 5 0 -10 -5 0 5 5 5 5 0 -5 0 0 5 5 5 5 0 -5 -10 5 5 5 5 5 0 -10 -10 0 5 0 0 0 0 -10 -20 -10 -10 -5 -5 -10 -10 -20'),
  rows('-30 -40 -40 -50 -50 -40 -40 -30 -30 -40 -40 -50 -50 -40 -40 -30 -30 -40 -40 -50 -50 -40 -40 -30 -30 -40 -40 -50 -50 -40 -40 -30 -20 -30 -30 -40 -40 -30 -30 -20 -10 -20 -20 -20 -20 -20 -20 -10 20 20 0 0 0 0 20 20 20 30 10 0 0 10 30 20'),
]
const KING_END = rows('-50 -40 -30 -20 -20 -30 -40 -50 -30 -20 -10 0 0 -10 -20 -30 -30 -10 20 30 30 20 -10 -30 -30 -10 30 40 40 30 -10 -30 -30 -10 30 40 40 30 -10 -30 -30 -10 20 30 30 20 -10 -30 -30 -30 0 0 0 0 -30 -30 -50 -30 -30 -30 -30 -30 -30 -50')

/** Score for the side to move, in hundredths of a pawn. */
export function evaluate(p: Position): number {
  let score = 0
  let heavy = 0
  let kings = 0
  let kingsEnd = 0
  const b = p.board
  for (let s = 0; s < 64; s++) {
    const v = b[s]
    if (!v) continue
    const side = v > 0 ? 1 : -1
    const kind = v * side
    const sq = side === 1 ? s : s ^ 56
    if (kind === K) {
      kings += side * PST[K][sq]
      kingsEnd += side * KING_END[sq]
    } else {
      if (kind !== P) heavy += VALUE[kind]
      score += side * (VALUE[kind] + PST[kind][sq])
    }
  }
  const mid = Math.min(1, heavy / 5200)
  return (score + kings * mid + kingsEnd * (1 - mid)) * p.side
}

const MATE = 100_000
class OutOfTime extends Error {}

interface Entry {
  depth: number
  score: number
  flag: 0 | 1 | 2 // exact, at least, at most
  best: number
}

class Search {
  nodes = 0
  tt = new Map<string, Entry>()
  p: Position
  stopAt: number
  constructor(p: Position, stopAt: number) {
    this.p = p
    this.stopAt = stopAt
  }

  tick() {
    if ((++this.nodes & 1023) === 0 && performance.now() > this.stopAt) throw new OutOfTime()
  }

  order(moves: number[], first: number) {
    const b = this.p.board
    const rank = (m: number) => {
      if (m === first) return 1e6
      const victim = Math.abs(b[to(m)])
      return (victim ? 10 * VALUE[victim] - VALUE[Math.abs(b[from(m)])] + 1e4 : 0) + (promo(m) ? VALUE[promo(m)] : 0)
    }
    return moves.map((m) => [rank(m), m]).sort((x, y) => y[0] - x[0]).map((x) => x[1])
  }

  /** Only captures from here, so a trade is never judged halfway. */
  quiet(alpha: number, beta: number): number {
    this.tick()
    const p = this.p
    const still = evaluate(p)
    if (still >= beta) return still
    alpha = Math.max(alpha, still)
    let best = still
    for (const m of this.order(pseudoMoves(p, true), 0)) {
      const u = make(p, m)
      if (inCheck(p, -p.side as Side)) {
        unmake(p, m, u)
        continue
      }
      const v = this.safely(m, u, () => -this.quiet(-beta, -alpha))
      if (v > best) best = v
      if (v > alpha) alpha = v
      if (alpha >= beta) break
    }
    return best
  }

  /** Runs with a move made, and always takes it back. */
  safely(m: number, u: ReturnType<typeof make>, f: () => number): number {
    try {
      return f()
    } finally {
      unmake(this.p, m, u)
    }
  }

  search(depth: number, alpha: number, beta: number, ply: number): number {
    this.tick()
    const p = this.p
    const check = inCheck(p)
    if (check) depth++
    if (depth <= 0) return this.quiet(alpha, beta)
    if (p.half >= 100) return 0
    const key = `${p.board.join()}${p.side}${p.castle}${p.ep}`
    const hit = this.tt.get(key)
    if (hit && hit.depth >= depth && ply > 0) {
      if (hit.flag === 0 || (hit.flag === 1 && hit.score >= beta) || (hit.flag === 2 && hit.score <= alpha)) return hit.score
    }
    const alpha0 = alpha
    let best = -Infinity
    let bestMove = 0
    for (const m of this.order(pseudoMoves(p), hit?.best ?? 0)) {
      const u = make(p, m)
      if (inCheck(p, -p.side as Side)) {
        unmake(p, m, u)
        continue
      }
      const v = this.safely(m, u, () => -this.search(depth - 1, -beta, -alpha, ply + 1))
      if (v > best) {
        best = v
        bestMove = m
      }
      if (v > alpha) alpha = v
      if (alpha >= beta) break
    }
    if (best === -Infinity) return check ? -MATE + ply : 0
    if (this.tt.size > 200_000) this.tt.clear()
    this.tt.set(key, { depth, score: best, flag: best <= alpha0 ? 2 : best >= beta ? 1 : 0, best: bestMove })
    return best
  }
}

export interface Strength {
  depth: number
  ms: number
  noise: number // how far below the best move it may stray
  blunder: number // chance of not looking at all
}
export const STRENGTH: Record<Level, Strength> = {
  easy: { depth: 1, ms: 300, noise: 90, blunder: 0.12 },
  medium: { depth: 3, ms: 900, noise: 25, blunder: 0 },
  hard: { depth: 12, ms: 1600, noise: 0, blunder: 0 },
}

export function bestMove(position: Position, level: Level, rand: () => number = Math.random, strength = STRENGTH[level]): number {
  const p = clonePosition(position)
  let moves = legalMoves(p)
  if (moves.length <= 1 || rand() < strength.blunder) return moves[Math.floor(rand() * moves.length)]
  const s = new Search(p, performance.now() + strength.ms)
  // shuffle first, so equal moves don't always come out the same
  moves = moves.map((m) => [rand(), m]).sort((x, y) => x[0] - y[0]).map((x) => x[1])
  let scored: [number, number][] = s.order(moves, 0).map((m) => [0, m])
  try {
    for (let depth = 1; depth <= strength.depth; depth++) {
      const next: [number, number][] = []
      let alpha = -Infinity
      for (const [, m] of scored) {
        const u = make(p, m)
        const v = s.safely(m, u, () => -s.search(depth - 1, -Infinity, strength.noise ? Infinity : -alpha, 1))
        next.push([v, m])
        alpha = Math.max(alpha, v)
      }
      next.sort((x, y) => y[0] - x[0])
      scored = next
      if (Math.abs(scored[0][0]) > MATE - 100) break
    }
  } catch (e) {
    if (!(e instanceof OutOfTime)) throw e
  }
  const good = scored.filter(([v]) => v >= scored[0][0] - strength.noise)
  return good[strength.noise ? Math.floor(rand() * good.length) : 0][1]
}

