/** A man on the board that keeps its identity as it moves, so it can glide. */
export interface Man {
  id: number
  piece: number
  sq: number
}
let nextId = 1

/** Matches the new board to the men already there. */
export function track(men: Man[], board: number[]): Man[] {
  const stay = men.filter((m) => board[m.sq] === m.piece)
  const loose = men.filter((m) => board[m.sq] !== m.piece)
  const held = new Set(stay.map((m) => m.sq))
  const out = [...stay]
  board.forEach((piece, sq) => {
    if (!piece || held.has(sq)) return
    // the same man elsewhere, or the pawn that got promoted (and back, on undo)
    let i = loose.findIndex((m) => m.piece === piece)
    if (i < 0) i = loose.findIndex((m) => m.piece * piece > 0 && (Math.abs(m.piece) === 1 || Math.abs(piece) === 1))
    const from = i < 0 ? null : loose.splice(i, 1)[0]
    out.push({ id: from?.id ?? nextId++, piece, sq })
  })
  return out.sort((a, b) => a.id - b.id) // a steady order keeps the glide smooth
}

/** Men taken from one side, strongest first. */
export function taken(board: number[], side: 1 | -1): number[] {
  const start = [0, 8, 2, 2, 2, 1]
  const left = start.map((n, kind) => n - board.filter((v) => v === kind * side).length)
  const promoted = left.reduce((n, v) => n + Math.max(0, -v), 0)
  left[1] -= promoted // those pawns became something else
  return [5, 4, 3, 2, 1].flatMap((kind) => Array<number>(Math.max(0, left[kind])).fill(kind * side))
}
