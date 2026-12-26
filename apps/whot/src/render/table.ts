// Stitched places on the linen for the market and the pile.
import type { Palette } from '@kit/render/palette'
import { drawStitches, rng, type Ctx, type Stitch } from '@kit/render/thread'

export interface Box {
  x: number
  y: number
  w: number
  h: number
  r: number
}

function rrect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  r = Math.max(0, Math.min(r, w / 2, h / 2))
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}
const rr = (ctx: Ctx, b: Box) => rrect(ctx, b.x, b.y, b.w, b.h, b.r)

/** A rounded rect as short running stitches. */
export function rectStitches(b: Box, period: number, duty: number): Stitch[] {
  const straight = [b.w - 2 * b.r, b.h - 2 * b.r]
  const arc = (Math.PI / 2) * b.r
  const total = 2 * (straight[0] + straight[1]) + 4 * arc
  // point at distance d, clockwise from the top-left corner's end
  const at = (d: number): [number, number] => {
    d = ((d % total) + total) % total
    const corners: [number, number][] = [[b.x + b.w - b.r, b.y + b.r], [b.x + b.w - b.r, b.y + b.h - b.r], [b.x + b.r, b.y + b.h - b.r], [b.x + b.r, b.y + b.r]]
    const starts: [number, number][] = [[b.x + b.r, b.y], [b.x + b.w, b.y + b.r], [b.x + b.w - b.r, b.y + b.h], [b.x, b.y + b.h - b.r]]
    const dir = [[1, 0], [0, 1], [-1, 0], [0, -1]]
    for (let i = 0; i < 4; i++) {
      const len = straight[i % 2]
      if (d <= len) return [starts[i][0] + dir[i][0] * d, starts[i][1] + dir[i][1] * d]
      d -= len
      if (d <= arc) {
        const a = -Math.PI / 2 + (i * Math.PI) / 2 + d / b.r
        return [corners[i][0] + Math.cos(a) * b.r, corners[i][1] + Math.sin(a) * b.r]
      }
      d -= arc
    }
    return starts[0]
  }
  const n = Math.max(4, Math.round(total / period))
  const step = total / n
  return Array.from({ length: n }, (_, i) => [...at(i * step), ...at(i * step + step * duty)] as const)
}

/** A stitched outline where each stack of cards sits. ctx is in css px. */
export function drawPlaces(ctx: Ctx, places: Omit<Box, 'r'>[], pal: Palette, seed = 7) {
  const rand = rng(seed)
  for (const p of places) {
    const c = p.w * 0.36 // drawing unit: stitches scale with the cards
    const pad = c * 0.13
    const box = { x: p.x - pad, y: p.y - pad, w: p.w + pad * 2, h: p.h + pad * 2, r: p.w * 0.13 }
    ctx.beginPath()
    rr(ctx, box)
    ctx.fillStyle = pal.holeShade
    ctx.fill()
    drawStitches(ctx, rectStitches(box, c * 0.24, 0.62), { color: pal.ring, width: Math.max(1.2, c * 0.05), pal, rand, tone: 0.08, shadow: 0.8, light: 0.65 })
  }
}
