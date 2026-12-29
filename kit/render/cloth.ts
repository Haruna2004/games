// Cloth and filled embroidery: satin stitch inside any shape, stem-stitched outlines, cotton patches.
import { rrect } from './hoop'
import type { Palette } from './palette'
import { closed, css, drawStitches, mix, rng, shadow, type Ctx, type RGB, type Stitch, type ThreadPalette } from './thread'

export const TILT = (-32 * Math.PI) / 180 // satin stitch direction

type Canvas = HTMLCanvasElement
type MakeCanvas = (w: number, h: number) => Canvas
export let makeCanvas: MakeCanvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h })
/** For scripts that draw outside a browser. */
export const setCanvasMaker = (f: MakeCanvas) => (makeCanvas = f)

export type Pt = readonly [number, number]

/** Overlapping stem stitches along a closed outline. */
export function outline(pts: Pt[], w: number): Stitch[] {
  const out: Stitch[] = []
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length]
    const len = Math.hypot(b[0] - a[0], b[1] - a[1])
    const n = Math.max(1, Math.round(len / (w * 2.4)))
    for (let k = 0; k < n; k++) {
      const t1 = k / n
      const t2 = Math.min(1, (k + 1.35) / n)
      out.push([a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1, a[0] + (b[0] - a[0]) * t2, a[1] + (b[1] - a[1]) * t2])
    }
  })
  closed.add(out)
  return out
}

/** A whole sheet of satin stitch. Slow to draw, so anything that fills many shapes with the same thread keeps one. */
export function satinSheet(w: number, h: number, color: RGB, thread: number, pal: ThreadPalette, seed: number): Canvas {
  if (pal.stuff) return makeCanvas(1, 1) // satin() won't ask for it
  const threads = makeCanvas(w, h)
  const t = threads.getContext('2d')!
  t.fillStyle = css(mix(color, pal.shadeMix, 0.3))
  t.fillRect(0, 0, w, h)
  const rand = rng(seed)
  const dx = Math.cos(TILT)
  const dy = Math.sin(TILT)
  const R = Math.hypot(w, h) / 2
  const lines: Stitch[] = []
  for (let o = -R; o <= R; o += thread * 0.62) {
    const px = w / 2 - dy * o + (rand() - 0.5) * thread * 0.2
    const py = h / 2 + dx * o + (rand() - 0.5) * thread * 0.2
    lines.push([px - dx * R, py - dy * R, px + dx * R, py + dy * R])
  }
  drawStitches(t, lines, { color, width: thread, pal, rand, tone: 0.09, holes: false, twist: false, shadow: 0.5, light: 0.55, edge: 0.8 })
  return threads
}

/** Fills whatever `paint` draws (a shape or some lettering) with satin stitch. ctx must be in device px. */
export function satin(ctx: Ctx, w: number, h: number, paint: (c: Ctx) => void, color: RGB, thread: number, pal: ThreadPalette, seed: number, sheet = satinSheet(w, h, color, thread, pal, seed)) {
  if (pal.stuff) return pal.stuff.solid(ctx, w, h, paint, color, pal as Palette)
  const layer = makeCanvas(w, h)
  const l = layer.getContext('2d')!
  l.fillStyle = '#000'
  paint(l)
  l.globalCompositeOperation = 'source-in'
  l.drawImage(sheet, 0, 0)

  ctx.save()
  shadow(ctx, css(pal.shadowInk, 0.42), thread * 0.9, thread * 0.25, thread * 0.45)
  ctx.drawImage(layer, 0, 0)
  ctx.restore()
  layer.width = 0 // phones are slow to take canvas memory back by themselves
}

/** A plain cotton patch with a fine weave and a pressed edge. */
export function cotton(ctx: Ctx, w: number, h: number, base: RGB, pal: ThreadPalette, weave: number, r = w * 0.09) {
  if (pal.stuff) return pal.stuff.slab(ctx, w, h, base, pal as Palette, r)
  ctx.save()
  ctx.beginPath()
  rrect(ctx, 0, 0, w, h, r)
  ctx.clip()
  ctx.fillStyle = css(base)
  ctx.fillRect(0, 0, w, h)
  const rand = rng(11)
  const gap = Math.max(2, w / 74)
  ctx.lineWidth = gap * 0.5
  for (const [len, across, along] of [[w, h, true], [h, w, false]] as const) {
    for (let p = 0; p < across; p += gap) {
      ctx.strokeStyle = css(rand() < 0.5 ? pal.shadeMix : pal.lightMix, weave * (0.4 + rand()))
      ctx.beginPath()
      if (along) ctx.moveTo(0, p), ctx.lineTo(len, p)
      else ctx.moveTo(p, 0), ctx.lineTo(p, len)
      ctx.stroke()
    }
  }
  const g = ctx.createLinearGradient(0, 0, w, h)
  g.addColorStop(0, css(pal.lightMix, 0.16))
  g.addColorStop(0.5, css(pal.lightMix, 0))
  g.addColorStop(1, css(pal.shadowInk, 0.08))
  ctx.fillStyle = g
  ctx.fillRect(0, 0, w, h)
  // folded edge
  ctx.beginPath()
  rrect(ctx, 0, 0, w, h, r)
  ctx.strokeStyle = css(pal.shadowInk, 0.28)
  ctx.lineWidth = w * 0.014
  ctx.stroke()
  ctx.restore()
}
