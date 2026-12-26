// Embroidery primitives. Everything is drawn as thread: layered strokes with a cast shadow,
// a twisted body, a dark edge away from the light and a sheen toward it. Light comes from top-left.
import { C, type RGB } from './palette'

export type Ctx = CanvasRenderingContext2D
export type Seg = readonly [number, number, number, number]
export type Pt = readonly [number, number]

/** Seeded PRNG (mulberry32), returns [0,1). */
export function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const mix = (a: RGB, b: RGB, t: number): RGB => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
]
export const dark = (c: RGB, t: number) => mix(c, C.shade, t)
export const lite = (c: RGB, t: number) => mix(c, C.light, t)
export const rgba = (c: RGB, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`
/** Cast-shadow colour, deepened on dark cloth. */
export const ink = (a: number) => rgba(C.shadowInk, Math.min(0.92, a * C.shadowK))

/** Canvas shadows ignore transforms; this keeps them in drawing units. */
export function castShadow(ctx: Ctx, color: string, blur: number, ox: number, oy: number) {
  const k = ctx.getTransform().a || 1
  ctx.shadowColor = color
  ctx.shadowBlur = blur * k
  ctx.shadowOffsetX = ox * k
  ctx.shadowOffsetY = oy * k
}
export function noShadow(ctx: Ctx) {
  ctx.shadowColor = 'transparent'
  ctx.shadowBlur = 0
  ctx.shadowOffsetX = ctx.shadowOffsetY = 0
}

const LX = -0.63
const LY = -0.77

export interface StitchOpts {
  color: RGB
  w: number
  rand?: () => number
  /** per-stitch tone wobble, 0..1 */
  tone?: number
  /** strength multipliers */
  shadow?: number
  sheen?: number
  twist?: boolean
  holes?: boolean
}

/** Separate stitches (each a short straight thread). */
export function stitches(ctx: Ctx, segs: readonly Seg[], o: StitchOpts) {
  if (!segs.length) return
  const { color, w } = o
  const rand = o.rand ?? rng(7)
  const tone = o.tone ?? 0.07
  ctx.save()
  ctx.lineCap = 'round'

  // cast shadow, offset down-right
  ctx.strokeStyle = ink(0.3 * (o.shadow ?? 1))
  ctx.lineWidth = w * 1.15
  ctx.beginPath()
  for (const [a, b, c, d] of segs) {
    ctx.moveTo(a + w * 0.28, b + w * 0.36)
    ctx.lineTo(c + w * 0.28, d + w * 0.36)
  }
  ctx.stroke()

  // body, each stitch a touch lighter or darker
  ctx.lineWidth = w
  for (const [a, b, c, d] of segs) {
    const k = (rand() - 0.5) * 2 * tone
    ctx.strokeStyle = rgba(k > 0 ? lite(color, k * 1.5) : dark(color, -k * 1.3))
    ctx.beginPath()
    ctx.moveTo(a, b)
    ctx.lineTo(c, d)
    ctx.stroke()
  }

  // twist: fine slanted ticks
  if (o.twist !== false && w > 1.6) {
    ctx.lineCap = 'butt'
    ctx.strokeStyle = rgba(dark(color, 0.5), 0.3)
    ctx.lineWidth = Math.max(0.5, w * 0.15)
    ctx.beginPath()
    for (const [a, b, c, d] of segs) twistTicks(ctx, a, b, c, d, w, rand() * w)
    ctx.stroke()
    ctx.lineCap = 'round'
  }

  // dark edge away from the light, sheen toward it
  ctx.lineWidth = w * 0.28
  ctx.strokeStyle = rgba(dark(color, 0.45), 0.5)
  ctx.beginPath()
  for (const s of segs) offsetLine(ctx, s, -w * 0.34, 0)
  ctx.stroke()
  const sheen = o.sheen ?? 1
  ctx.lineWidth = w * 0.3
  ctx.strokeStyle = rgba(lite(color, Math.min(1, 0.5 * sheen)), Math.min(1, 0.62 * sheen))
  ctx.beginPath()
  for (const s of segs) offsetLine(ctx, s, w * 0.2, w * 0.45)
  ctx.stroke()

  if (o.holes) {
    ctx.fillStyle = ink(0.2)
    ctx.beginPath()
    for (const [a, b, c, d] of segs) {
      const len = Math.hypot(c - a, d - b) || 1
      const ux = ((c - a) / len) * w * 0.6
      const uy = ((d - b) / len) * w * 0.6
      dot(ctx, a - ux, b - uy, w * 0.42)
      dot(ctx, c + ux, d + uy, w * 0.42)
    }
    ctx.fill()
  }
  ctx.restore()
}

function dot(ctx: Ctx, x: number, y: number, r: number) {
  ctx.moveTo(x + r, y)
  ctx.arc(x, y, r, 0, Math.PI * 2)
}

/** A line shifted along its light-facing normal by `off`, shortened at both ends by `trim`. */
function offsetLine(ctx: Ctx, [a, b, c, d]: Seg, off: number, trim: number) {
  const len = Math.hypot(c - a, d - b) || 1
  const ux = (c - a) / len
  const uy = (d - b) / len
  let nx = -uy
  let ny = ux
  if (nx * LX + ny * LY < 0) {
    nx = -nx
    ny = -ny
  }
  const t = Math.min(trim, len * 0.35)
  ctx.moveTo(a + ux * t + nx * off, b + uy * t + ny * off)
  ctx.lineTo(c - ux * t + nx * off, d - uy * t + ny * off)
}

function twistTicks(ctx: Ctx, a: number, b: number, c: number, d: number, w: number, start: number) {
  const len = Math.hypot(c - a, d - b)
  if (len < w) return
  const ux = (c - a) / len
  const uy = (d - b) / len
  const h = w * 0.42
  for (let s = start + w * 0.3; s < len - w * 0.3; s += w * 0.95) {
    const x = a + ux * s
    const y = b + uy * s
    ctx.moveTo(x - uy * h - ux * h * 0.7, y + ux * h - uy * h * 0.7)
    ctx.lineTo(x + uy * h + ux * h * 0.7, y - ux * h + uy * h * 0.7)
  }
}

/** Points along a polyline every `step` units (with the local direction). */
export function walk(pts: readonly Pt[], step: number, start = 0): { x: number; y: number; ux: number; uy: number }[] {
  const out: { x: number; y: number; ux: number; uy: number }[] = []
  let carry = start
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1]
    const [bx, by] = pts[i]
    const len = Math.hypot(bx - ax, by - ay)
    if (!len) continue
    const ux = (bx - ax) / len
    const uy = (by - ay) / len
    let s = carry
    for (; s < len; s += step) out.push({ x: ax + ux * s, y: ay + uy * s, ux, uy })
    carry = s - len
  }
  return out
}

/**
 * Couched cord: a thick twisted cord laid along each polyline, tacked down
 * with small stitches of a second thread.
 */
export function cord(ctx: Ctx, lines: readonly (readonly Pt[])[], o: { color: RGB; w: number; tack: RGB; tackEvery: number }) {
  const { color, w } = o
  const path = (dx = 0, dy = 0) => {
    ctx.beginPath()
    for (const l of lines) {
      ctx.moveTo(l[0][0] + dx, l[0][1] + dy)
      for (let i = 1; i < l.length; i++) ctx.lineTo(l[i][0] + dx, l[i][1] + dy)
    }
  }
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  // soft shadow where the cord sits proud of the cloth
  castShadow(ctx, ink(0.45), w * 0.5, w * 0.18, w * 0.3)
  ctx.strokeStyle = rgba(dark(color, 0.2))
  ctx.lineWidth = w
  path()
  ctx.stroke()
  noShadow(ctx)

  // body
  ctx.strokeStyle = rgba(color)
  ctx.lineWidth = w * 0.86
  path()
  ctx.stroke()

  // underside dark, top sheen (cord is round: offset strokes fake the volume)
  ctx.strokeStyle = rgba(dark(color, 0.35), 0.55)
  ctx.lineWidth = w * 0.3
  path(w * 0.14, w * 0.2)
  ctx.stroke()
  ctx.strokeStyle = rgba(lite(color, 0.35), 0.5)
  ctx.lineWidth = w * 0.22
  path(-w * 0.1, -w * 0.14)
  ctx.stroke()

  // plies: S-twist slants all the way along
  ctx.lineCap = 'butt'
  ctx.lineWidth = Math.max(0.6, w * 0.12)
  ctx.strokeStyle = rgba(dark(color, 0.55), 0.55)
  ctx.beginPath()
  const h = w * 0.44
  for (const l of lines) {
    for (const p of walk(l, w * 0.55, w * 0.2)) {
      const nx = -p.uy
      const ny = p.ux
      ctx.moveTo(p.x - nx * h - p.ux * h * 0.55, p.y - ny * h - p.uy * h * 0.55)
      ctx.lineTo(p.x + nx * h + p.ux * h * 0.55, p.y + ny * h + p.uy * h * 0.55)
    }
  }
  ctx.stroke()
  ctx.strokeStyle = rgba(lite(color, 0.45), 0.35)
  ctx.beginPath()
  for (const l of lines) {
    for (const p of walk(l, w * 0.55, w * 0.42)) {
      const nx = -p.uy
      const ny = p.ux
      ctx.moveTo(p.x - nx * h * 0.6 - p.ux * h * 0.3, p.y - ny * h * 0.6 - p.uy * h * 0.3)
      ctx.lineTo(p.x - nx * h * 0.1 + p.ux * h * 0.05, p.y - ny * h * 0.1 + p.uy * h * 0.05)
    }
  }
  ctx.stroke()
  ctx.restore()

  // couching tacks across the cord
  const tacks: Seg[] = []
  const r = rng(91)
  for (const l of lines) {
    for (const p of walk(l, o.tackEvery, o.tackEvery * 0.5)) {
      const nx = -p.uy
      const ny = p.ux
      const s = w * 0.78
      const j = (r() - 0.5) * w * 0.12
      tacks.push([p.x - nx * s + j, p.y - ny * s, p.x + nx * s + j, p.y + ny * s])
    }
  }
  stitches(ctx, tacks, { color: o.tack, w: Math.max(0.8, w * 0.2), rand: r, twist: false, shadow: 0.8, holes: true })
}

/**
 * Satin stitch: parallel threads across a shape. `shape` adds the outline path (not filled).
 * `box` is the area to cover [x, y, w, h].
 */
export function satin(
  ctx: Ctx, shape: (ctx: Ctx) => void, box: readonly [number, number, number, number],
  o: { color: RGB; w: number; angle: number; rand: () => number; dome?: number; sheen?: number },
) {
  const [bx, by, bw, bh] = box
  const cx = bx + bw / 2
  const cy = by + bh / 2
  const R = Math.hypot(bw, bh) / 2 + o.w
  const dx = Math.cos(o.angle)
  const dy = Math.sin(o.angle)
  const segs: Seg[] = []
  const gap = o.w * 0.62
  for (let s = -R; s <= R; s += gap) {
    const px = cx - dy * s
    const py = cy + dx * s
    const j = () => (o.rand() - 0.5) * o.w * 0.3
    const a = (o.rand() - 0.5) * 0.03
    const ex = dx - dy * a
    const ey = dy + dx * a
    segs.push([px - ex * R + j(), py - ey * R + j(), px + ex * R + j(), py + ey * R + j()])
  }
  ctx.save()
  ctx.beginPath()
  shape(ctx)
  ctx.clip()
  ctx.fillStyle = rgba(dark(o.color, 0.25))
  ctx.fillRect(bx - o.w, by - o.w, bw + o.w * 2, bh + o.w * 2)
  stitches(ctx, segs, { color: o.color, w: o.w, rand: o.rand, tone: 0.09, shadow: 0.5, sheen: o.sheen ?? 0.75 })
  if (o.dome !== 0) {
    const r = Math.max(bw, bh) / 2
    const g = ctx.createRadialGradient(cx - r * 0.4, cy - r * 0.45, r * 0.05, cx, cy, r * 1.05)
    const k = o.dome ?? 1
    g.addColorStop(0, rgba(C.light, 0.28 * k))
    g.addColorStop(0.4, rgba(C.light, 0.05 * k))
    g.addColorStop(0.75, rgba(C.shade, 0.05 * k))
    g.addColorStop(1, rgba(C.shade, 0.3 * k))
    ctx.fillStyle = g
    ctx.fillRect(bx - o.w, by - o.w, bw + o.w * 2, bh + o.w * 2)
  }
  ctx.restore()
}

/** Stem stitch along a polyline: overlapping slanted stitches, reads as a twisted line. */
export function stemLine(pts: readonly Pt[], w: number, closed = false): Seg[] {
  const p = closed ? [...pts, pts[0]] : pts
  const out: Seg[] = []
  const step = w * 1.5
  const marks = walk(p, step)
  for (let i = 0; i < marks.length; i++) {
    const a = marks[i]
    const b = marks[Math.min(marks.length - 1, i + 1)]
    if (a === b && !closed) break
    const n = closed ? marks[(i + 1) % marks.length] : b
    const nx = -a.uy
    const ny = a.ux
    out.push([a.x - nx * w * 0.18, a.y - ny * w * 0.18, n.x + (n.x - a.x) * 0.5 + nx * w * 0.18, n.y + (n.y - a.y) * 0.5 + ny * w * 0.18])
  }
  return out
}

/** Back stitch: end-to-end dashes along a polyline. */
export function backLine(pts: readonly Pt[], len: number, gap = 0.12): Seg[] {
  const out: Seg[] = []
  for (const m of walk(pts, len)) {
    out.push([m.x + m.ux * len * gap, m.y + m.uy * len * gap, m.x + m.ux * len * (1 - gap), m.y + m.uy * len * (1 - gap)])
  }
  return out
}

/** French knot: a tiny raised ball of wrapped thread. */
export function knot(ctx: Ctx, x: number, y: number, r: number, color: RGB, rand: () => number = rng(3)) {
  ctx.save()
  castShadow(ctx, ink(0.45), r * 0.6, r * 0.25, r * 0.4)
  ctx.fillStyle = rgba(dark(color, 0.2))
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fill()
  noShadow(ctx)
  // wraps
  ctx.lineCap = 'round'
  ctx.lineWidth = r * 0.42
  for (let i = 0; i < 3; i++) {
    const a = rand() * Math.PI * 2
    ctx.strokeStyle = rgba(i === 2 ? lite(color, 0.25) : color)
    ctx.beginPath()
    ctx.arc(x + Math.cos(a) * r * 0.15, y + Math.sin(a) * r * 0.15, r * (0.62 - i * 0.12), a, a + Math.PI * 1.25)
    ctx.stroke()
  }
  const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, 0, x, y, r)
  g.addColorStop(0, rgba(C.light, 0.55))
  g.addColorStop(0.5, rgba(C.light, 0))
  g.addColorStop(1, rgba(C.shade, 0.25))
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

/** Points on a circle or ellipse arc. */
export function arcPts(cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, n: number): Pt[] {
  const out: Pt[] = []
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n
    out.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry])
  }
  return out
}

/** Make an offscreen canvas of `size` device pixels and draw into it. */
export function sprite(w: number, h: number, draw: (ctx: Ctx) => void): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.ceil(w))
  c.height = Math.max(1, Math.ceil(h))
  const ctx = c.getContext('2d')!
  draw(ctx)
  return c
}
