// Embroidery hoop + stitched cell rings. Drawn once per size/theme/dpr.
import { COLS, ROWS } from '../../shared/game'
import type { Palette } from './palette'
import { drawFrame, drawRimShadow, rr, type Box } from '@kit/render/hoop'
import { css, drawStitches, ringStitches, rng, shadow, type Ctx } from '@kit/render/thread'

// Proportions in units of one cell pitch
const U = {
  wood: 0.4,
  pad: 0.24,
  lane: 1.0, // aim lane above the grid (ghost piece lives here)
  top: 0.42, // room above the hoop for the brass screw
  side: 0.14,
  bottom: 0.24,
  radius: 1.05,
}
export const UNITS_W = COLS + 2 * U.pad + 2 * U.wood + 2 * U.side
export const UNITS_H = U.top + ROWS + 2 * U.pad + 2 * U.wood + U.lane + U.bottom

export interface Layout {
  cell: number
  width: number
  height: number
  hoop: Box
  inner: Box
  wood: number
  gridX: number
  gridY: number
  laneY: number // centre y of the aim lane
  holeR: number
  ringR: number
  pieceSize: number // css box of a piece sprite
}

/** Geometry for a given cell pitch (css px). */
export function layoutFor(cell: number): Layout {
  const c = cell
  const hx = U.side * c
  const hy = U.top * c
  const hw = (COLS + 2 * U.pad + 2 * U.wood) * c
  const hh = (ROWS + 2 * U.pad + 2 * U.wood + U.lane) * c
  const wood = U.wood * c
  const gridX = hx + wood + U.pad * c
  const gridY = hy + wood + U.pad * c + U.lane * c
  return {
    cell: c,
    width: UNITS_W * c,
    height: UNITS_H * c,
    hoop: { x: hx, y: hy, w: hw, h: hh, r: U.radius * c },
    inner: { x: hx + wood, y: hy + wood, w: hw - 2 * wood, h: hh - 2 * wood, r: U.radius * c - wood },
    wood,
    gridX,
    gridY,
    laneY: gridY - c * 0.56,
    holeR: c * 0.385,
    ringR: c * 0.445,
    pieceSize: c * 0.94,
  }
}

/** Largest layout that fits a box. */
export function fitLayout(w: number, h: number): Layout {
  return layoutFor(Math.max(8, Math.min(w / UNITS_W, h / UNITS_H)))
}

export const cellCenter = (l: Layout, col: number, row: number) => ({
  x: l.gridX + (col + 0.5) * l.cell,
  y: l.gridY + (ROWS - 1 - row + 0.5) * l.cell,
})

/** Draw fabric tint, holes, ring stitches, wooden hoop and screw. ctx is in css px. */
export function drawBoard(ctx: Ctx, l: Layout, pal: Palette, seed = 7) {
  const c = l.cell
  const rand = rng(seed)
  const { inner } = l

  // --- taut fabric inside the hoop
  ctx.save()
  ctx.beginPath()
  rr(ctx, inner)
  ctx.fillStyle = pal.tautTint
  ctx.fill()
  ctx.clip()
  // soft centre glow (fabric pulled tight catches light)
  const g = ctx.createRadialGradient(
    inner.x + inner.w * 0.42, inner.y + inner.h * 0.4, c,
    inner.x + inner.w / 2, inner.y + inner.h / 2, Math.max(inner.w, inner.h) * 0.75,
  )
  g.addColorStop(0, css(pal.lightMix, 0.07))
  g.addColorStop(1, css(pal.shadowInk, 0.06))
  ctx.fillStyle = g
  ctx.fillRect(inner.x, inner.y, inner.w, inner.h)
  ctx.restore()

  // --- holes: recessed with inner shadow
  for (let col = 0; col < COLS; col++) {
    for (let row = 0; row < ROWS; row++) {
      const { x, y } = cellCenter(l, col, row)
      drawHole(ctx, x, y, l.holeR, pal)
    }
  }

  // --- ring stitches (running stitch, muted thread)
  const w = Math.max(1, c * 0.058)
  const ringsAll = []
  for (let col = 0; col < COLS; col++) {
    for (let row = 0; row < ROWS; row++) {
      const { x, y } = cellCenter(l, col, row)
      ringsAll.push(...ringStitches(x, y, l.ringR, 13, 0.64, rand, c * 0.008))
    }
  }
  drawStitches(ctx, ringsAll, { color: pal.ring, width: w, pal, rand, tone: 0.08, shadow: 0.8, light: 0.65 })

  drawRimShadow(ctx, l, pal)
  drawFrame(ctx, l, pal, rand)
}

function drawHole(ctx: Ctx, x: number, y: number, r: number, pal: Palette) {
  ctx.save()
  // bright lip on the lit (bottom-right) side, just outside the hole
  ctx.beginPath()
  ctx.arc(x, y, r + r * 0.03, Math.PI * -0.1, Math.PI * 0.75)
  ctx.strokeStyle = pal.holeRim
  ctx.lineWidth = Math.max(0.8, r * 0.05)
  ctx.lineCap = 'round'
  ctx.stroke()

  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fillStyle = pal.holeShade
  ctx.fill()
  ctx.clip()
  // inner shadow from the top-left wall
  ctx.beginPath()
  ctx.rect(x - r * 3, y - r * 3, r * 6, r * 6)
  ctx.arc(x, y, r, 0, Math.PI * 2, true)
  shadow(ctx, pal.holeShadow, r * 0.45, r * 0.16, r * 0.22)
  ctx.fillStyle = '#000'
  ctx.fill()
  ctx.restore()
}
