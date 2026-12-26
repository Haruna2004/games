// Red and gold buttons. A king wears a satin crown.
import { drawPiece } from '@kit/render/buttons'
import { satin } from '@kit/render/cloth'
import type { Palette } from '@kit/render/palette'
import { spriteMaker } from '@kit/render/sprite'
import type { Ctx } from '@kit/render/thread'

export const toneOf = (piece: number) => (piece > 0 ? 0 : 1)

/** 1 man, 2 king; negative for the gold side. */
export function drawMan(ctx: Ctx, piece: number, size: number, pal: Palette) {
  drawPiece(ctx, toneOf(piece), pal, size)
  if (Math.abs(piece) !== 2) return
  const crown = (c: Ctx) => {
    c.save()
    c.translate(size * 0.485, size * 0.47)
    c.scale(size * 0.25, size * 0.25)
    c.beginPath()
    for (const [x, y] of [[-0.86, 0.72], [-1, -0.42], [-0.5, 0.06], [0, -0.8], [0.5, 0.06], [1, -0.42], [0.86, 0.72]]) c.lineTo(x, y)
    c.closePath()
    c.fill()
    for (const [x, y] of [[-1, -0.5], [0, -0.88], [1, -0.5]]) c.beginPath(), c.arc(x, y, 0.17, 0, 7), c.fill()
    c.restore()
  }
  satin(ctx, size, size, crown, piece > 0 ? pal.felt : pal.card, Math.max(1.2, size * 0.028), pal, 9)
}

export const manSprite = spriteMaker<number>((ctx, piece, size, pal) => drawMan(ctx, piece, size, pal))
