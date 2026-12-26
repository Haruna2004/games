/** Men taken from one side, strongest first. */
export function taken(board: number[], side: 1 | -1): number[] {
  const start = [0, 8, 2, 2, 2, 1]
  const left = start.map((n, kind) => n - board.filter((v) => v === kind * side).length)
  const promoted = left.reduce((n, v) => n + Math.max(0, -v), 0)
  left[1] -= promoted // those pawns became something else
  return [5, 4, 3, 2, 1].flatMap((kind) => Array<number>(Math.max(0, left[kind])).fill(kind * side))
}
