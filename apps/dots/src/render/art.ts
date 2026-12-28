import { drawSquareBoard, patch, type SquareBoard } from '@kit/render/board'
import { drawPiece } from '@kit/render/buttons'
import { PALETTE, type Palette, type Theme } from '@kit/render/palette'
import { spriteMaker } from '@kit/render/sprite'
import { css, drawStitches, mix, rng, shadow, type Ctx, type Stitch } from '@kit/render/thread'
import { N } from '../../shared/game'

export const EDGE = 0.36 // cloth round the outer dots, in cells

/** A French knot where threads can meet. */
function knot(ctx: Ctx, x: number, y: number, r: number, pal: Palette) {
  const color = mix(pal.ring, pal.shadeMix, 0.22)
  ctx.save()
  shadow(ctx, css(pal.shadowInk, 0.45), r * 0.7, r * 0.2, r * 0.35)
  ctx.fillStyle = css(color)
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
  ctx.lineCap = 'round'
  for (const [k, a] of [[0.72, 0.5], [0.4, 0.75]]) {
    ctx.strokeStyle = css(mix(color, pal.lightMix, 0.55), a)
    ctx.lineWidth = r * 0.24
    ctx.beginPath()
    ctx.arc(x - r * 0.05, y - r * 0.05, r * k, Math.PI * 0.9, Math.PI * 1.75)
    ctx.stroke()
  }
}

export function drawCloth(ctx: Ctx, l: SquareBoard, theme: Theme) {
  const pal = PALETTE[theme]
  drawSquareBoard(ctx, l, pal, theme, () => {
    const s = l.size / (N + EDGE * 2)
    // chalked guides, so the boxes to come can be seen
    ctx.strokeStyle = css(pal.ring, theme === 'light' ? 0.3 : 0.26)
    ctx.lineWidth = Math.max(1, s * 0.02)
    ctx.setLineDash([s * 0.05, s * 0.09])
    ctx.beginPath()
    for (let i = 0; i <= N; i++) {
      const at = (EDGE + i) * s
      ctx.moveTo(EDGE * s, at)
      ctx.lineTo((EDGE + N) * s, at)
      ctx.moveTo(at, EDGE * s)
      ctx.lineTo(at, (EDGE + N) * s)
    }
    ctx.stroke()
    ctx.setLineDash([])
    for (let r = 0; r <= N; r++) for (let c = 0; c <= N; c++) knot(ctx, (EDGE + c) * s, (EDGE + r) * s, s * 0.085, pal)
  })
}

/** A line from one knot to the next: three back stitches, across the middle of the box. */
export function drawLine(ctx: Ctx, tone: number, flat: boolean, s: number, pal: Palette) {
  const rand = rng(17 + tone)
  const ends = [0.09, 0.355, 0.375, 0.625, 0.645, 0.91]
  const line: Stitch[] = [0, 2, 4].map((i) => {
    const wob = (rand() - 0.5) * 0.014 * s
    const [a, b, mid] = [ends[i] * s, ends[i + 1] * s, s / 2]
    return flat ? [a, mid + wob, b, mid - wob] : [mid + wob, a, mid - wob, b]
  })
  drawStitches(ctx, line, { color: pal.seats[tone], width: s * 0.105, pal, rand, tone: 0.05 })
}

/** A closed box: a patch of the player's cloth, sewn down, with their button. */
export function drawBox(ctx: Ctx, tone: number, s: number, pal: Palette) {
  const m = s * 0.12
  const w = s - m * 2
  patch(ctx, m, m, w, w, mix(pal.seats[tone], pal.felt, 0.42), pal, rng(3 + tone))
  const stitches: Stitch[] = []
  const e = m + w * 0.1
  const f = s - e
  for (let k = 0; k < 6; k++) {
    const [a, b] = [e + ((f - e) * (k + 0.14)) / 6, e + ((f - e) * (k + 0.8)) / 6]
    stitches.push([a, e, b, e], [a, f, b, f], [e, a, e, b], [f, a, f, b])
  }
  drawStitches(ctx, stitches, { color: mix(pal.seats[tone], pal.shadeMix, 0.12), width: s * 0.028, pal, rand: rng(9), shadow: 0.5, twist: false })
  const b = s * 0.46
  ctx.translate((s - b) / 2, (s - b) / 2)
  drawPiece(ctx, tone, pal, b)
  ctx.setTransform(1, 0, 0, 1, 0, 0)
}

export const lineSprite = spriteMaker<string>((ctx, what, s, pal) => drawLine(ctx, Number(what[1]), what[0] === 'h', s, pal))
export const boxSprite = spriteMaker<number>((ctx, tone, s, pal) => drawBox(ctx, tone, s, pal))
