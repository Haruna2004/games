// Chess moves on a plain 64-square board. Square 0 is a8, 63 is h1. White is +, black is -.
// Moves are packed in one number: from | to << 6 | promotion << 12.
export const P = 1, N = 2, B = 3, R = 4, Q = 5, K = 6
export type Side = 1 | -1

export interface Position {
  board: number[]
  side: Side // to move
  castle: number // bits: 1 white short, 2 white long, 4 black short, 8 black long
  ep: number // square a pawn just skipped over, or -1
  half: number // half-moves since a capture or pawn move
}

const BACK = [R, N, B, Q, K, B, N, R]
export const startPosition = (): Position => ({
  board: [...BACK.map((p) => -p), ...Array(8).fill(-P), ...Array(32).fill(0), ...Array(8).fill(P), ...BACK],
  side: 1, castle: 15, ep: -1, half: 0,
})

export const from = (m: number) => m & 63
export const to = (m: number) => (m >> 6) & 63
export const promo = (m: number) => m >> 12
export const move = (a: number, b: number, p = 0) => a | (b << 6) | (p << 12)

// --- where each piece could go on an empty board ---
const at = (r: number, c: number) => (r >= 0 && r < 8 && c >= 0 && c < 8 ? r * 8 + c : -1)
const each = <T>(f: (r: number, c: number) => T) => Array.from({ length: 64 }, (_, s) => f(s >> 3, s & 7))
const hops = (d: number[][]) => each((r, c) => d.map(([y, x]) => at(r + y, c + x)).filter((s) => s >= 0))
const KNIGHT = hops([[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]])
const DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [-1, 1], [1, -1], [1, 1]] // straights, then diagonals
const KING = hops(DIRS)
const RAYS = each((r, c) =>
  DIRS.map(([y, x]) => {
    const out: number[] = []
    for (let i = 1, s; (s = at(r + y * i, c + x * i)) >= 0; i++) out.push(s)
    return out
  }),
)

export function attacked(b: number[], sq: number, by: Side): boolean {
  for (const s of KNIGHT[sq]) if (b[s] === N * by) return true
  for (const s of KING[sq]) if (b[s] === K * by) return true
  // a white pawn attacks up the board, so it stands one row below its target
  const c = sq & 7
  const row = sq + 8 * by
  if (row >= 0 && row < 64) {
    if (c > 0 && b[row - 1] === P * by) return true
    if (c < 7 && b[row + 1] === P * by) return true
  }
  for (let d = 0; d < 8; d++) {
    for (const s of RAYS[sq][d]) {
      const p = b[s] * by
      if (!p) continue
      if (p === Q || p === (d < 4 ? R : B)) return true
      break
    }
  }
  return false
}

export const kingSquare = (b: number[], side: Side) => b.indexOf(K * side)
export const inCheck = (p: Position, side: Side = p.side) => attacked(p.board, kingSquare(p.board, side), -side as Side)

/** Every move that obeys how pieces move; may leave the king in check. */
export function pseudoMoves(p: Position, capturesOnly = false): number[] {
  const { board: b, side } = p
  const out: number[] = []
  const pawn = (a: number, z: number) => {
    if (z < 8 || z > 55) for (const q of capturesOnly ? [Q] : [Q, N, R, B]) out.push(move(a, z, q))
    else out.push(move(a, z))
  }
  for (let s = 0; s < 64; s++) {
    const piece = b[s] * side
    if (piece <= 0) continue
    if (piece === P) {
      const up = -8 * side
      const c = s & 7
      const z = s + up
      if (b[z] === 0 && (!capturesOnly || z < 8 || z > 55)) {
        pawn(s, z)
        if (!capturesOnly && s >> 3 === (side === 1 ? 6 : 1) && b[z + up] === 0) out.push(move(s, z + up))
      }
      if (c > 0 && (b[z - 1] * side < 0 || z - 1 === p.ep)) pawn(s, z - 1)
      if (c < 7 && (b[z + 1] * side < 0 || z + 1 === p.ep)) pawn(s, z + 1)
    } else if (piece === N || piece === K) {
      for (const z of (piece === N ? KNIGHT : KING)[s]) if (capturesOnly ? b[z] * side < 0 : b[z] * side <= 0) out.push(move(s, z))
    } else {
      for (let d = piece === B ? 4 : 0, end = piece === R ? 4 : 8; d < end; d++) {
        for (const z of RAYS[s][d]) {
          const hit = b[z] * side
          if (hit > 0) break
          if (hit < 0 || !capturesOnly) out.push(move(s, z))
          if (hit) break
        }
      }
    }
  }
  if (!capturesOnly) {
    const k = side === 1 ? 60 : 4
    const short = side === 1 ? 1 : 4
    const foe = -side as Side
    if (p.castle & (short | (short << 1)) && b[k] === K * side && !attacked(b, k, foe)) {
      if (p.castle & short && !b[k + 1] && !b[k + 2] && b[k + 3] === R * side && !attacked(b, k + 1, foe)) out.push(move(k, k + 2))
      if (p.castle & (short << 1) && !b[k - 1] && !b[k - 2] && !b[k - 3] && b[k - 4] === R * side && !attacked(b, k - 1, foe)) out.push(move(k, k - 2))
    }
  }
  return out
}

// castling rights that die when a square is left or taken
const RIGHTS: Record<number, number> = { 60: 3, 63: 1, 56: 2, 4: 12, 7: 4, 0: 8 }

export interface Undo {
  taken: number
  castle: number
  ep: number
  half: number
}

/** Plays a move in place. Returns what `unmake` needs. */
export function make(p: Position, m: number): Undo {
  const { board: b, side } = p
  const a = from(m)
  const z = to(m)
  const piece = b[a]
  const undo = { taken: b[z], castle: p.castle, ep: p.ep, half: p.half }
  b[a] = 0
  b[z] = promo(m) ? promo(m) * side : piece
  p.half = undo.taken || piece === P * side ? 0 : p.half + 1
  if (piece === P * side && z === p.ep) b[z + 8 * side] = 0
  if (piece === K * side && Math.abs(z - a) === 2) {
    const [ra, rz] = z > a ? [z + 1, z - 1] : [z - 2, z + 1]
    b[rz] = b[ra]
    b[ra] = 0
  }
  p.ep = piece === P * side && Math.abs(z - a) === 16 ? (a + z) / 2 : -1
  p.castle &= ~((RIGHTS[a] ?? 0) | (RIGHTS[z] ?? 0))
  p.side = -side as Side
  return undo
}

export function unmake(p: Position, m: number, u: Undo) {
  const side = -p.side as Side
  const { board: b } = p
  const a = from(m)
  const z = to(m)
  b[a] = promo(m) ? P * side : b[z]
  b[z] = u.taken
  if (b[a] === P * side && z === u.ep) b[z + 8 * side] = -P * side
  if (b[a] === K * side && Math.abs(z - a) === 2) {
    const [ra, rz] = z > a ? [z + 1, z - 1] : [z - 2, z + 1]
    b[ra] = b[rz]
    b[rz] = 0
  }
  p.side = side
  p.castle = u.castle
  p.ep = u.ep
  p.half = u.half
}

export const clonePosition = (p: Position): Position => ({ board: p.board.slice(), side: p.side, castle: p.castle, ep: p.ep, half: p.half })

export function legalMoves(position: Position): number[] {
  const p = clonePosition(position)
  return pseudoMoves(p).filter((m) => {
    const u = make(p, m)
    const ok = !inCheck(p, -p.side as Side)
    unmake(p, m, u)
    return ok
  })
}

/** Two positions are "the same" for repetition when this matches. */
export function positionKey(p: Position): string {
  // an en passant square only counts if a pawn could really take
  const ep = p.ep >= 0 && legalMoves(p).some((m) => to(m) === p.ep && Math.abs(p.board[from(m)]) === P) ? p.ep : -1
  return `${p.board.map((v) => (v < 0 ? 'pnbrqk'[-v - 1] : v ? 'PNBRQK'[v - 1] : '.')).join('')}${p.side}${p.castle}${ep}`
}

/** Nobody could ever mate: bare kings, one minor piece, or bishops all on one colour. */
export function deadMaterial(b: number[]): boolean {
  const rest = b.flatMap((v, s) => (v && Math.abs(v) !== K ? [[Math.abs(v), ((s >> 3) + s) & 1]] : []))
  if (rest.length <= 1) return rest.every(([v]) => v === N || v === B)
  return rest.every(([v, shade]) => v === B && shade === rest[0][1])
}
