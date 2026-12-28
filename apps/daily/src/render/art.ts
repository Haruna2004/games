import { cotton, satin } from '@kit/render/cloth'
import { rrect } from '@kit/render/hoop'
import type { Palette, RGB } from '@kit/render/palette'
import { spriteMaker } from '@kit/render/sprite'
import { css, drawStitches, mix, rng, type Ctx, type Stitch } from '@kit/render/thread'
import type { Mark } from '../../shared/game'

const CLOTH: Record<Mark, RGB> = { right: [86, 136, 98], near: [222, 164, 58], miss: [128, 114, 102] }

/** A square of cotton with one satin letter. `mark` 'typed' is plain cream. */
export function drawTile(ctx: Ctx, letter: string, mark: Mark | 'typed', size: number, pal: Palette) {
  const cloth = mark === 'typed' ? pal.felt : CLOTH[mark]
  cotton(ctx, size, size, cloth, pal, 0.07, size * 0.14)
  // how it's sewn on also tells them apart: right is a double row, near a single one
  const m = size * 0.075
  const thread = mark === 'typed' ? mix(pal.felt, pal.shadeMix, 0.3) : mix(cloth, pal.lightMix, 0.62)
  const sides = (d: number): Stitch[] => {
    const n = 6
    const long = size - 2 * d
    return Array.from({ length: n }, (_, i) => [d + ((i + 0.2) / n) * long, d + ((i + 0.8) / n) * long] as const).flatMap(([a, b]) => [[a, d, b, d], [a, size - d, b, size - d], [d, a, d, b], [size - d, a, size - d, b]] as Stitch[])
  }
  if (mark !== 'miss') drawStitches(ctx, sides(m), { color: thread, width: size * 0.024, pal, rand: rng(3), holes: false, shadow: 0.6 })
  if (mark === 'right') drawStitches(ctx, sides(m * 1.75), { color: thread, width: size * 0.018, pal, rand: rng(4), holes: false, shadow: 0.5 })
  const ink: RGB = mark === 'typed' ? pal.ink : mark === 'near' ? [66, 40, 14] : pal.felt
  satin(ctx, size, size, (c) => {
    c.font = `700 ${size * 0.66}px Lora, Georgia, serif`
    c.textAlign = 'center'
    c.textBaseline = 'alphabetic'
    c.fillText(letter, size / 2, size * 0.735)
    c.lineWidth = size * 0.018
    c.strokeStyle = '#000'
    c.strokeText(letter, size / 2, size * 0.735)
  }, ink, Math.max(1.5, size * 0.036), pal, letter.charCodeAt(0))
}

export const tileSprite = spriteMaker<string>((ctx, what, size, pal) => drawTile(ctx, what[0], what.slice(1) as Mark | 'typed', size, pal))

/** An empty square: just the chalk line where a patch will go. */
export function drawEmpty(ctx: Ctx, size: number, pal: Palette) {
  ctx.beginPath()
  rrect(ctx, size * 0.05, size * 0.05, size * 0.9, size * 0.9, size * 0.13)
  ctx.fillStyle = css(pal.lightMix, 0.16)
  ctx.fill()
  ctx.lineWidth = Math.max(1, size * 0.022)
  ctx.setLineDash([size * 0.09, size * 0.06])
  ctx.strokeStyle = css(pal.ring, 0.75)
  ctx.stroke()
}
export const emptySprite = spriteMaker<'empty'>((ctx, _, size, pal) => drawEmpty(ctx, size, pal))
