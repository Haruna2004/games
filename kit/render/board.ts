// A square board stretched in the embroidery hoop: geometry, taut cloth and frame.
import { drawFrame, drawRimShadow, rr, type Frame } from './hoop'
import type { Palette, Theme } from './palette'
import { css, rng, shadow, type Ctx } from './thread'

// as a share of the playing area
const U = { pad: 0.013, wood: 0.031, side: 0.009, top: 0.036, bottom: 0.014 }
const W = 1 + 2 * (U.pad + U.wood + U.side)
const H = 1 + 2 * (U.pad + U.wood) + U.top + U.bottom

export interface SquareBoard extends Frame {
  width: number
  height: number
  x: number // the playing area
  y: number
  size: number
}

export function fitSquare(w: number, h: number, max = 620): SquareBoard {
  const b = Math.max(80, Math.min(max, w / W, h / H))
  const wood = U.wood * b
  const pad = U.pad * b
  const r = pad * 3.2 // rounder than this and the corner squares would be cut
  const hoop = { x: U.side * b, y: U.top * b, w: b + 2 * (wood + pad), h: b + 2 * (wood + pad), r: r + wood }
  return {
    width: W * b, height: H * b, size: b, wood, hoop,
    inner: { x: hoop.x + wood, y: hoop.y + wood, w: b + 2 * pad, h: b + 2 * pad, r },
    x: hoop.x + wood + pad, y: hoop.y + wood + pad,
    cell: wood / 0.4,
  }
}

/** Cloth, whatever `draw` sews on it (in playing-area coordinates), then the frame on top. */
export function drawSquareBoard(ctx: Ctx, l: SquareBoard, pal: Palette, theme: Theme, draw: () => void) {
  ctx.save()
  ctx.beginPath()
  rr(ctx, l.inner)
  ctx.fillStyle = theme === 'light' ? 'rgba(255, 253, 246, 0.5)' : 'rgba(255, 226, 190, 0.06)'
  ctx.fill()
  ctx.clip()
  ctx.translate(l.x, l.y)
  draw()
  ctx.restore()
  drawRimShadow(ctx, l, pal)
  drawFrame(ctx, l, pal, rng(7))
}

/** One sewn-on patch of cloth: soft edge shadow, weave and a light corner. */
export function patch(ctx: Ctx, x: number, y: number, w: number, h: number, color: readonly [number, number, number], pal: Palette, rand: () => number, alpha = 1) {
  ctx.save()
  shadow(ctx, css(pal.shadowInk, 0.28), Math.min(w, h) * 0.05, 0, Math.min(w, h) * 0.02)
  ctx.fillStyle = css(color, alpha)
  ctx.fillRect(x, y, w, h)
  ctx.restore()
  ctx.save()
  ctx.beginPath()
  ctx.rect(x, y, w, h)
  ctx.clip()
  const gap = Math.max(1.3, Math.min(2.4, w / 18))
  ctx.lineWidth = gap * 0.5
  for (let k = 0; k < 2; k++)
    for (let p = 0; p < (k ? w : h); p += gap) {
      ctx.strokeStyle = css(rand() < 0.5 ? pal.shadeMix : pal.lightMix, 0.03 + rand() * 0.07)
      ctx.beginPath()
      if (k) ctx.moveTo(x + p, y), ctx.lineTo(x + p, y + h)
      else ctx.moveTo(x, y + p), ctx.lineTo(x + w, y + p)
      ctx.stroke()
    }
  const g = ctx.createLinearGradient(x, y, x + w, y + h)
  g.addColorStop(0, css(pal.lightMix, 0.14))
  g.addColorStop(0.5, css(pal.lightMix, 0))
  g.addColorStop(1, css(pal.shadowInk, 0.07))
  ctx.fillStyle = g
  ctx.fillRect(x, y, w, h)
  ctx.restore()
}
