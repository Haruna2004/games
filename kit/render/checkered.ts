import { drawSquareBoard, patch, type SquareBoard } from './board'
import { PALETTE, type Theme } from './palette'
import { css, drawStitches, mix, rng, type Ctx, type RGB, type Stitch } from './thread'

/** Patchwork: 8 x 8 cream and tinted squares, with a running stitch along every seam. */
export function drawCheckered(ctx: Ctx, l: SquareBoard, theme: Theme, tint: RGB, coords: 'normal' | 'flipped' | null) {
  const pal = PALETTE[theme]
  const s = l.size / 8
  const rand = rng(21)
  const cream = theme === 'light' ? pal.felt : mix(pal.felt, pal.shadeMix, 0.2)
  drawSquareBoard(ctx, l, pal, theme, () => {
    for (let i = 0; i < 64; i++) {
      const [r, c] = [i >> 3, i & 7]
      patch(ctx, c * s, r * s, s, s, (r + c) % 2 ? tint : cream, pal, rand)
    }
    const seams: Stitch[] = []
    for (let k = 0; k <= 8; k++)
      for (let j = 0; j < 8 * 4; j++) {
        const a = (j + 0.2) * (s / 4)
        const b = (j + 0.8) * (s / 4)
        seams.push([a, k * s, b, k * s], [k * s, a, k * s, b])
      }
    drawStitches(ctx, seams, { color: mix(tint, pal.shadeMix, 0.3), width: Math.max(0.9, s * 0.026), pal, rand, holes: false, twist: false, shadow: 0.6, light: 0.7 })
    if (!coords) return
    const flipped = coords === 'flipped'
    ctx.font = `600 ${s * 0.19}px 'Inter Variable', Inter, sans-serif`
    for (let k = 0; k < 8; k++) {
      ctx.fillStyle = css(mix(tint, pal.shadeMix, 0.62), 0.85)
      ctx.textAlign = 'left'
      ctx.textBaseline = 'top'
      ctx.fillText(String(flipped ? k + 1 : 8 - k), s * 0.06, k * s + s * 0.07)
      ctx.textAlign = 'right'
      ctx.textBaseline = 'alphabetic'
      ctx.fillText('abcdefgh'[flipped ? 7 - k : k], (k + 1) * s - s * 0.06, 8 * s - s * 0.07)
    }
  })
}
