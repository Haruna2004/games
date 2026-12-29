// What every material is made with: grain that tiles, and shapes that catch the light.
import { closed, css, mix, rng, shadow, type Ctx, type RGB, type Stitch, type ThreadPalette } from '../render/thread'
import type { LookId } from './types'

const canvas = (w: number, h: number) => Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.ceil(w)), height: Math.max(1, Math.ceil(h)) })

/** Smooth noise from 0 to 1 that repeats every 1 in both directions; gx by gy bumps. */
function noise(gx: number, gy: number, seed: number) {
  const rand = rng(seed)
  const v = Float32Array.from({ length: gx * gy }, rand)
  const s = (t: number) => t * t * (3 - 2 * t)
  return (x: number, y: number) => {
    x = (x - Math.floor(x)) * gx
    y = (y - Math.floor(y)) * gy
    const [i, j] = [Math.floor(x) % gx, Math.floor(y) % gy]
    const [u, w] = [s(x - Math.floor(x)), s(y - Math.floor(y))]
    const [i2, j2] = [(i + 1) % gx, (j + 1) % gy]
    const a = v[j * gx + i] + (v[j * gx + i2] - v[j * gx + i]) * u
    const b = v[j2 * gx + i] + (v[j2 * gx + i2] - v[j2 * gx + i]) * u
    return a + (b - a) * w
  }
}

/** Light and shade at a spot, -1 to 1. */
const GRAIN: Record<LookId, () => (x: number, y: number) => number> = {
  wood: () => {
    const [bend, wide, streak, pore, along] = [noise(2, 5, 1), noise(1, 9, 2), noise(5, 170, 3), noise(16, 220, 4), noise(3, 3, 5)]
    return (x, y) => {
      const ring = Math.sin((y * 11 + bend(x, y) * 3.4 + wide(x, y) * 1.2) * Math.PI * 2)
      const dark = Math.max(0, pore(x, y) - 0.74) * 2.6
      return ring * Math.abs(ring) * 0.2 + (streak(x, y) - 0.5) * 0.5 + (along(x, y) - 0.5) * 0.24 - dark * 0.6
    }
  },
  plastic: () => {
    const [a, b] = [noise(170, 170, 1), noise(5, 5, 2)]
    return (x, y) => (a(x, y) - 0.5) * 0.09 + (b(x, y) - 0.5) * 0.05
  },
  paper: () => {
    const [a, b, c, d] = [noise(256, 256, 1), noise(90, 90, 2), noise(24, 24, 3), noise(120, 30, 4)]
    return (x, y) => (a(x, y) - 0.5) * 0.24 + (b(x, y) - 0.5) * 0.2 + (c(x, y) - 0.5) * 0.12 + (d(x, y) - 0.5) * 0.1
  },
  metal: () => {
    const [a, b, c] = [noise(3, 256, 1), noise(9, 128, 2), noise(1, 40, 3)]
    return (x, y) => (a(x, y) - 0.5) * 0.44 + (b(x, y) - 0.5) * 0.2 + (c(x, y) - 0.5) * 0.14
  },
  // light bent by ripples: bright where the cells of a net meet
  water: () => {
    const n = 5
    const rand = rng(8)
    const pts = Array.from({ length: n * n }, () => [rand(), rand()])
    const [wx, wy] = [noise(7, 7, 3), noise(7, 7, 4)]
    return (x, y) => {
      const u = (x + (wx(x, y) - 0.5) * 0.17 + 1) * n
      const v = (y + (wy(x, y) - 0.5) * 0.17 + 1) * n
      const [i, j] = [Math.floor(u), Math.floor(v)]
      let [f1, f2] = [9, 9]
      for (let a = -1; a < 2; a++)
        for (let b = -1; b < 2; b++) {
          const p = pts[((j + b + n) % n) * n + ((i + a + n) % n)]
          const d = Math.hypot(i + a + p[0] - u, j + b + p[1] - v)
          if (d < f1) [f1, f2] = [d, f1]
          else if (d < f2) f2 = d
        }
      const net = Math.exp(-(f2 - f1) * 9)
      return net * 0.85 + Math.exp(-(f2 - f1) * 2.6) * 0.25 - 0.2
    }
  },
}

const grains = new Map<string, HTMLCanvasElement>()
/** The grain alone, see-through, to lay over any colour. */
export function grain(id: LookId, size: number, shade: RGB, light: RGB, strength = 1): HTMLCanvasElement {
  const key = `${id}|${size}|${shade}|${light}|${strength}`
  let c = grains.get(key)
  if (c) return c
  c = canvas(size, size)
  const ctx = c.getContext('2d')!
  const img = ctx.createImageData(size, size)
  const at = GRAIN[id]()
  for (let y = 0, k = 0; y < size; y++)
    for (let x = 0; x < size; x++, k += 4) {
      const v = at(x / size, y / size) * strength
      const col = v < 0 ? shade : light
      img.data[k] = col[0]
      img.data[k + 1] = col[1]
      img.data[k + 2] = col[2]
      img.data[k + 3] = Math.min(1, Math.abs(v)) * 255
    }
  ctx.putImageData(img, 0, 0)
  grains.set(key, c)
  return c
}

/** Fills the current clip or box with grain. `span` = how wide one repeat is; `turn` lays it upright. */
export function rub(ctx: Ctx, id: LookId, pal: ThreadPalette, box: [number, number, number, number], span: number, o: { strength?: number; at?: [number, number]; turn?: boolean; alpha?: number } = {}) {
  const size = id === 'wood' || id === 'metal' ? 512 : 256
  const p = ctx.createPattern(grain(id, size, pal.shadeMix, pal.lightMix, o.strength), 'repeat')
  if (!p) return
  const m = new DOMMatrix().translate(...(o.at ?? [0, 0]))
  if (o.turn) m.rotateSelf(90)
  p.setTransform(m.scale(span / size))
  ctx.save()
  ctx.globalAlpha *= o.alpha ?? 1
  ctx.fillStyle = p
  ctx.fillRect(...box)
  ctx.restore()
}

export interface Mould {
  /** How deep the edge catches light. */
  edge: number
  soft?: number
  hi?: number
  lo?: number
  /** Drop shadow: how far it floats. */
  lift: number
  dim?: number
  alpha?: number
  /** The other way round: light from below, as through glass. */
  glass?: boolean
  /** Paints the body once it's filled with its colour; only the shape itself is touched. */
  body?: (c: Ctx) => void
}

/** Cuts a shape and gives it thickness. All lengths in the units of ctx, whatever its scale. */
export function mould(ctx: Ctx, [x, y, w, h]: [number, number, number, number], paint: (c: Ctx) => void, color: RGB, pal: ThreadPalette, o: Mould) {
  const k = ctx.getTransform().a || 1
  const [W, H] = [Math.ceil(w * k), Math.ceil(h * k)]
  if (W < 1 || H < 1) return
  const layer = () => {
    const c = canvas(W, H)
    const g = c.getContext('2d')!
    g.setTransform(k, 0, 0, k, -x * k, -y * k)
    return [c, g] as const
  }
  const [mask, m] = layer()
  m.fillStyle = m.strokeStyle = '#000'
  paint(m)

  const [body, b] = layer()
  b.save()
  b.setTransform(1, 0, 0, 1, 0, 0)
  b.drawImage(mask, 0, 0)
  b.restore()
  b.globalCompositeOperation = 'source-atop'
  b.fillStyle = css(color)
  b.fillRect(x, y, w, h)
  o.body?.(b)

  // an edge: everything outside the shape moved a little, blurred, kept only where the shape is
  const [rim, r] = layer()
  const soft = o.soft ?? o.edge * 1.4
  const side = (dir: number, tint: string) => {
    r.setTransform(1, 0, 0, 1, 0, 0)
    r.globalCompositeOperation = 'copy'
    r.shadowColor = 'transparent'
    r.fillStyle = tint
    r.fillRect(0, 0, W, H)
    r.globalCompositeOperation = 'destination-out'
    r.shadowColor = '#000'
    r.shadowBlur = soft * k
    r.shadowOffsetX = W * 2 + o.edge * k * 0.8 * dir
    r.shadowOffsetY = o.edge * k * dir
    r.drawImage(mask, -W * 2, 0)
    b.save()
    b.setTransform(1, 0, 0, 1, 0, 0)
    b.drawImage(rim, 0, 0)
    b.restore()
  }
  const [up, down] = o.glass ? [-1, 1] : [1, -1]
  side(down, css(pal.shadeMix, o.lo ?? 0.4))
  side(up, css(pal.lightMix, o.hi ?? 0.6))

  ctx.save()
  ctx.globalAlpha *= o.alpha ?? 1
  if (o.lift > 0) shadow(ctx, css(pal.shadowInk, o.dim ?? pal.shadowAlpha * 1.3), o.lift * 1.6, o.lift * 0.45, o.lift * 0.75)
  ctx.drawImage(body, x, y, W / k, H / k)
  ctx.restore()
  mask.width = body.width = rim.width = 0
}

/** Sewing leaves gaps; a cut or a wire doesn't. Closes the gaps in a running stitch. */
export const joined = (all: readonly Stitch[]): Stitch[] =>
  all.map(([a, b, c, d]) => {
    const [x, y] = [(c - a) * 0.34, (d - b) * 0.34]
    return [a - x, b - y, c + x, d + y]
  })

export function trace(ctx: Ctx, lines: readonly Stitch[], w: number, style: string, dx = 0, dy = 0) {
  ctx.lineWidth = w
  ctx.strokeStyle = style
  ctx.beginPath()
  for (const [a, b, c, d] of lines) {
    ctx.moveTo(a + dx, b + dy)
    ctx.lineTo(c + dx, d + dy)
  }
  ctx.stroke()
}

/** A line cut into the surface: dark, with light on its far lip. */
export function groove(ctx: Ctx, lines: readonly Stitch[], w: number, color: RGB, pal: ThreadPalette, depth = 1) {
  ctx.save()
  ctx.lineCap = 'round'
  trace(ctx, lines, w, css(pal.lightMix, 0.5 * depth), w * 0.55, w * 0.65)
  trace(ctx, lines, w, css(mix(color, pal.shadeMix, 0.45 * depth)))
  ctx.restore()
}

/** A rod or cord lying on the surface. */
export function rod(ctx: Ctx, lines: readonly Stitch[], w: number, color: RGB, pal: ThreadPalette, o: { shadow?: number; hi?: number; lo?: number; alpha?: number } = {}) {
  ctx.save()
  ctx.lineCap = ctx.lineJoin = 'round'
  trace(ctx, lines, w * 1.1, css(pal.shadowInk, pal.shadowAlpha * (o.shadow ?? 1)), w * 0.24, w * 0.34)
  trace(ctx, lines, w, css(mix(color, pal.shadeMix, o.lo ?? 0.34), o.alpha))
  trace(ctx, lines, w * 0.74, css(color, o.alpha), -w * 0.07, -w * 0.09)
  trace(ctx, lines, w * 0.26, css(mix(color, pal.lightMix, 0.8), o.hi ?? 0.6), -w * 0.18, -w * 0.21)
  ctx.restore()
}

export const disc = (ctx: Ctx, x: number, y: number, r: number) => {
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
}

export const lineOf = (s: readonly Stitch[], whole = false) => (whole || closed.has(s) ? s : joined(s))
