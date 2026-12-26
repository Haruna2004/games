import { drawSquareBoard, patch, type SquareBoard } from '@kit/render/board'
import { outline, type Pt } from '@kit/render/cloth'
import { PALETTE, type Theme } from '@kit/render/palette'
import { css, drawStitches, mix, rng, type Ctx, type Stitch } from '@kit/render/thread'
import { BASE, HOME, LANE } from '../../shared/game'

export type Cell = readonly [number, number] // column, row; centres are whole numbers
/** A quarter turn clockwise, `n` times. */
export function turn([c, r]: Cell, n: number): Cell {
  let p: Cell = [c, r]
  for (let i = 0; i < ((n % 4) + 4) % 4; i++) p = [14 - p[1], p[0]]
  return p
}
// the bottom-left player's 13 squares, from their start; the other corners are the same, turned
const QUARTER: Cell[] = [[6, 13], [6, 12], [6, 11], [6, 10], [6, 9], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8], [0, 7], [0, 6]]
const NEST: Cell[] = [[1.6, 10.6], [3.4, 10.6], [1.6, 12.4], [3.4, 12.4]]
const DONE: Cell[] = [[6.45, 8.25], [7.55, 8.25], [7, 7.95], [7, 8.45]]

/** Where piece `p` stands, for a player whose corner is shown at `corner` (0 = bottom left). */
export function cellOf(corner: number, at: number, p: number): Cell {
  if (at === BASE) return turn(NEST[p], corner)
  if (at === HOME) return turn(DONE[p], corner)
  if (at >= LANE) return turn([7, 13 - (at - LANE)], corner)
  return turn(QUARTER[at % 13], corner + Math.floor(at / 13))
}

/** `spin` = quarter turns that bring your corner to the bottom left. */
export function drawLudoBoard(ctx: Ctx, l: SquareBoard, theme: Theme, spin: number) {
  const pal = PALETTE[theme]
  const s = l.size / 15
  const rand = rng(33)
  const cream = theme === 'light' ? pal.felt : mix(pal.felt, pal.shadeMix, 0.16)
  const seam = mix(pal.ring, pal.shadeMix, 0.12)
  const colour = (corner: number) => pal.seats[(corner - spin + 8) % 4] // corner on screen -> whose
  const at = (c: Cell): Pt => [(c[0] + 0.5) * s, (c[1] + 0.5) * s]
  const cell = (c: Cell, col: readonly [number, number, number]) => patch(ctx, c[0] * s, c[1] * s, s, s, col, pal, rand)

  drawSquareBoard(ctx, l, pal, theme, () => {
    for (let q = 0; q < 4; q++) {
      QUARTER.forEach((c, i) => cell(turn(c, q), i === 0 ? mix(colour(q), cream, 0.18) : cream))
      for (let i = 0; i < 5; i++) cell(turn([7, 13 - i], q), mix(colour(q), cream, 0.18))
    }

    const stitches: Stitch[] = []
    for (let q = 0; q < 4; q++) {
      // nests: a big coloured patch with a cream one sewn on top
      const [cx, cy] = turn([2.5, 11.5], q)
      const col = colour(q)
      patch(ctx, (cx - 2.5) * s, (cy - 2.5) * s, 6 * s, 6 * s, mix(col, cream, 0.12), pal, rand)
      const hem = (r: number): Pt[] => {
        const [x, y] = [(cx + 0.5) * s, (cy + 0.5) * s]
        return [[x - r * s, y - r * s], [x + r * s, y - r * s], [x + r * s, y + r * s], [x - r * s, y + r * s]]
      }
      patch(ctx, (cx - 1.45) * s, (cy - 1.45) * s, 3.9 * s, 3.9 * s, cream, pal, rand)
      drawStitches(ctx, dashes(hem(2.62), s * 0.42), { color: mix(col, pal.lightMix, 0.55), width: s * 0.09, pal, rand, holes: false, shadow: 0.5 })
      drawStitches(ctx, dashes(hem(1.72), s * 0.36), { color: col, width: s * 0.08, pal, rand, holes: false, shadow: 0.5 })
      for (const n of NEST) {
        const [x, y] = at(turn(n, q))
        ctx.beginPath()
        ctx.arc(x, y, s * 0.62, 0, Math.PI * 2)
        ctx.fillStyle = css(mix(col, cream, 0.62))
        ctx.fill()
        ctx.strokeStyle = css(mix(col, pal.shadeMix, 0.1), 0.7)
        ctx.lineWidth = s * 0.06
        ctx.setLineDash([s * 0.2, s * 0.13])
        ctx.stroke()
        ctx.setLineDash([])
      }
      // home: four triangles meeting in the middle
      const tri = ([[5.5, 8.5], [8.5, 8.5], [7, 7]] as Cell[]).map((c) => at(turn(c, q)))
      ctx.beginPath()
      tri.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
      ctx.closePath()
      ctx.fillStyle = css(mix(col, cream, 0.08))
      ctx.fill()
      drawStitches(ctx, outline(tri, s * 0.1), { color: mix(col, pal.lightMix, 0.5), width: s * 0.1, pal, rand, holes: false, shadow: 0.6 })
      // seams along this arm
      for (let i = 0; i <= 6; i++) stitches.push(...seamLine(at(turn([5.5, 8.5 + i], q)), at(turn([8.5, 8.5 + i], q)), 3))
      for (let i = 0; i <= 3; i++) stitches.push(...seamLine(at(turn([5.5 + i, 8.5], q)), at(turn([5.5 + i, 14.5], q)), 6))
      // stars: where nobody can be sent home
      for (const [c, thread] of [[QUARTER[8], mix(pal.ring, pal.shadeMix, 0.15)], [QUARTER[0], cream]] as const) star(...at(turn(c, q)), s * 0.34, thread)
    }
    drawStitches(ctx, stitches, { color: seam, width: Math.max(0.8, s * 0.055), pal, rand, holes: false, twist: false, shadow: 0.4, light: 0.6 })
  })

  function star(x: number, y: number, r: number, color: readonly [number, number, number]) {
    const pts: Pt[] = Array.from({ length: 10 }, (_, i) => {
      const a = -Math.PI / 2 + (i * Math.PI) / 5
      const k = i % 2 ? r * 0.44 : r
      return [x + Math.cos(a) * k, y + Math.sin(a) * k] as const
    })
    ctx.beginPath()
    pts.forEach(([a, b], i) => (i ? ctx.lineTo(a, b) : ctx.moveTo(a, b)))
    ctx.closePath()
    ctx.fillStyle = css(color, 0.75)
    ctx.fill()
    drawStitches(ctx, outline(pts, r * 0.16), { color, width: r * 0.16, pal, rand, holes: false, shadow: 0.5, light: 0.8 })
  }
}

const seamLine = (a: Pt, b: Pt, cells: number): Stitch[] => dashes([a, b], Math.hypot(b[0] - a[0], b[1] - a[1]) / cells / 3, false)

/** Running stitch along straight lines. */
function dashes(pts: Pt[], len: number, closed = true): Stitch[] {
  const out: Stitch[] = []
  for (let i = 0; i < pts.length - (closed ? 0 : 1); i++) {
    const a = pts[i]
    const b = pts[(i + 1) % pts.length]
    const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / len))
    for (let k = 0; k < n; k++) {
      const f = (t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
      const [p, q] = [f((k + 0.2) / n), f((k + 0.8) / n)]
      out.push([p[0], p[1], q[0], q[1]])
    }
  }
  return out
}
