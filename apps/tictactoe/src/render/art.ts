import { drawSquareBoard, type SquareBoard } from '@kit/render/board'
import { outline, satin, type Pt } from '@kit/render/cloth'
import { PALETTE, type Palette, type Theme } from '@kit/render/palette'
import { spriteMaker } from '@kit/render/sprite'
import { drawStitches, mix, rng, type Ctx, type Stitch } from '@kit/render/thread'

export type Mark = 'x' | 'o'
export const TONE: Record<Mark, number> = { x: 0, o: 3 }

/** A padded X or O with a stem-stitched edge. ctx in device px. */
export function drawMark(ctx: Ctx, mark: Mark, size: number, pal: Palette) {
  const c = size / 2
  const color = pal.seats[TONE[mark]]
  const thread = Math.max(1.4, size * 0.026)
  const edge = Math.max(1.2, size * 0.024)
  const dark = mix(color, pal.shadeMix, 0.34)
  const circle = (r: number): Pt[] => Array.from({ length: 48 }, (_, i) => [c + Math.cos((i / 48) * 2 * Math.PI) * r, c + Math.sin((i / 48) * 2 * Math.PI) * r] as const)
  const rings: Pt[][] = []
  if (mark === 'o') rings.push(circle(size * 0.32), circle(size * 0.165))
  else {
    // a plus sign, turned an eighth
    const [a, b] = [size * 0.076, size * 0.375]
    const plus = [[-a, -b], [a, -b], [a, -a], [b, -a], [b, a], [a, a], [a, b], [-a, b], [-a, a], [-b, a], [-b, -a], [-a, -a]]
    const k = Math.SQRT1_2
    rings.push(plus.map(([x, y]) => [c + (x - y) * k, c + (x + y) * k] as const))
  }
  satin(
    ctx, size, size,
    (g) => {
      g.beginPath()
      for (const ring of rings) {
        ring.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)))
        g.closePath()
      }
      g.fill('evenodd')
    },
    color, thread, pal, mark === 'x' ? 5 : 8,
  )
  const rand = rng(17)
  for (const ring of rings) drawStitches(ctx, outline(ring, edge), { color: dark, width: edge, pal, rand, holes: false, shadow: 0.7, light: 0.8 })
}
export const markSprite = spriteMaker<Mark>(drawMark)

/** Plain cloth with the grid sewn on in thick cord. */
export function drawGrid(ctx: Ctx, l: SquareBoard, theme: Theme) {
  const pal = PALETTE[theme]
  const s = l.size / 3
  const rand = rng(41)
  const cord = theme === 'light' ? mix(pal.ring, pal.shadeMix, 0.12) : pal.ring
  drawSquareBoard(ctx, l, pal, theme, () => {
    const lines: Stitch[] = []
    const [a, b] = [s * 0.12, 3 * s - s * 0.12]
    const n = 15
    for (const k of [s, 2 * s])
      for (let i = 0; i < n; i++) {
        const [p, q] = [a + ((b - a) * (i + 0.1)) / n, a + ((b - a) * (i + 0.9)) / n]
        lines.push([p, k, q, k], [k, p, k, q])
      }
    drawStitches(ctx, lines, { color: cord, width: s * 0.062, pal, rand, tone: 0.07 })
  })
}
