// Embroidered Whot cards: cream cotton with burgundy satin stitch, after the classic deck.
// Each face is drawn once per theme and cached as an image URL.
import { DECK, type Shape } from '../../shared/game'
import { rectStitches } from './table'
import { PALETTE, type Palette, type RGB, type Theme } from './palette'
import { css, drawStitches, mix, rng, shadow, type Ctx, type Stitch } from '@kit/render/thread'

export const CARD_RATIO = 1.5 // height / width
const TILT = (-32 * Math.PI) / 180 // satin stitch direction

type Canvas = HTMLCanvasElement
type MakeCanvas = (w: number, h: number) => Canvas
let makeCanvas: MakeCanvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h })
/** For scripts that draw outside a browser. */
export const setCanvasMaker = (f: MakeCanvas) => (makeCanvas = f)

type Pt = readonly [number, number]

/** Corner points of a shape centred on 0,0 within radius 1. Circles are handled apart. */
function corners(shape: Shape): Pt[] {
  const poly = (n: number, r: (i: number) => number, start = -Math.PI / 2): Pt[] =>
    Array.from({ length: n }, (_, i) => [Math.cos(start + (i / n) * Math.PI * 2) * r(i), Math.sin(start + (i / n) * Math.PI * 2) * r(i)] as const)
  switch (shape) {
    case 'circle':
      return poly(48, () => 0.96)
    case 'triangle':
      return [[0, -0.92], [1, 0.82], [-1, 0.82]]
    case 'square':
      return [[-0.86, -0.86], [0.86, -0.86], [0.86, 0.86], [-0.86, 0.86]]
    case 'star':
      return poly(10, (i) => (i % 2 ? 0.46 : 1.1)).map(([x, y]) => [x, y + 0.08] as const)
    case 'cross': {
      const a = 0.34
      const b = 0.98
      return [[-a, -b], [a, -b], [a, -a], [b, -a], [b, a], [a, a], [a, b], [-a, b], [-a, a], [-b, a], [-b, -a], [-a, -a]]
    }
  }
}

const place = (pts: Pt[], cx: number, cy: number, r: number): Pt[] => pts.map(([x, y]) => [cx + x * r, cy + y * r] as const)

function trace(ctx: Ctx, pts: Pt[]) {
  ctx.beginPath()
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
  ctx.closePath()
}

/** Overlapping stem stitches along a closed outline. */
function outline(pts: Pt[], w: number): Stitch[] {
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
  return out
}

/** Fills whatever `paint` draws (a shape or some lettering) with satin stitch. ctx must be in device px. */
function satin(ctx: Ctx, w: number, h: number, paint: (c: Ctx) => void, color: RGB, thread: number, pal: Palette, seed: number) {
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

  const layer = makeCanvas(w, h)
  const l = layer.getContext('2d')!
  l.fillStyle = '#000'
  paint(l)
  l.globalCompositeOperation = 'source-in'
  l.drawImage(threads, 0, 0)

  ctx.save()
  shadow(ctx, css(pal.shadowInk, 0.42), thread * 0.9, thread * 0.25, thread * 0.45)
  ctx.drawImage(layer, 0, 0)
  ctx.restore()
}

function rounded(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

const radius = (w: number) => w * 0.09

/** A plain cotton patch with a fine weave and a pressed edge. */
function cotton(ctx: Ctx, w: number, h: number, base: RGB, pal: Palette, weave: number) {
  ctx.save()
  rounded(ctx, 0, 0, w, h, radius(w))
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
  rounded(ctx, 0, 0, w, h, radius(w))
  ctx.strokeStyle = css(pal.shadowInk, 0.28)
  ctx.lineWidth = w * 0.014
  ctx.stroke()
  ctx.restore()
}

/** "Whot" twice, once each way up, like the back of the real deck. */
function lettering(ctx: Ctx, w: number, h: number, size: number, color: RGB, pal: Palette, thread: number) {
  const curl = (c: Ctx) => {
    // the swash that sweeps off the W
    c.lineWidth = size * 0.075
    c.lineCap = 'round'
    c.strokeStyle = '#000'
    const x = -size * 1.12
    const y = size * 0.16
    c.beginPath()
    c.moveTo(x + size * 0.12, y)
    c.bezierCurveTo(x - size * 0.2, y - size * 0.1, x - size * 0.36, y + size * 0.16, x - size * 0.18, y + size * 0.25)
    c.bezierCurveTo(x - size * 0.06, y + size * 0.3, x - size * 0.02, y + size * 0.14, x - size * 0.12, y + size * 0.13)
    c.stroke()
  }
  satin(ctx, w, h, (c) => {
    c.font = `700 ${size}px Lora, Georgia, serif`
    c.textAlign = 'center'
    c.textBaseline = 'alphabetic'
    for (const turn of [0, Math.PI]) {
      c.save()
      c.translate(w / 2, h / 2)
      c.rotate(turn)
      c.fillText('Whot', size * 0.06, size * 0.84)
      curl(c)
      c.restore()
    }
  }, color, thread, pal, 5)
}

export function drawCardFace(ctx: Ctx, id: number, w: number, pal: Palette) {
  const h = w * CARD_RATIO
  const card = DECK[id]
  const thread = Math.max(1.6, w * 0.021)
  cotton(ctx, w, h, pal.felt, pal, 0.05)

  // index in two corners, the second upside down
  const size = w * (card.n > 9 ? 0.245 : 0.29)
  const cx = w * (card.n > 9 ? 0.175 : 0.155)
  const small = w * 0.068
  const index = (c: Ctx) => {
    c.font = `700 ${size}px Lora, Georgia, serif`
    c.textAlign = 'center'
    c.textBaseline = 'alphabetic'
    for (const turn of [0, Math.PI]) {
      c.save()
      c.translate(w / 2, h / 2)
      c.rotate(turn)
      c.translate(-w / 2, -h / 2)
      c.fillText(String(card.n), cx, w * 0.285)
      // a little weight so the numbers read at a glance
      c.lineWidth = w * 0.012
      c.strokeStyle = '#000'
      c.strokeText(String(card.n), cx, w * 0.285)
      if (card.shape !== 'whot') trace(c, place(corners(card.shape), cx, w * 0.39, small)), c.fill()
      c.restore()
    }
  }
  satin(ctx, w, h, index, pal.card, thread * 0.85, pal, 3 + id)

  if (card.shape === 'whot') return lettering(ctx, w, h, w * 0.27, pal.card, pal, thread)

  const R = w * 0.315
  const big = place(corners(card.shape), w / 2, h / 2, R)
  satin(ctx, w, h, (c) => (trace(c, big), c.fill()), pal.card, thread * 1.25, pal, 40 + id)
  // padded sheen, then a stem-stitch edge
  ctx.save()
  trace(ctx, big)
  ctx.clip()
  const g = ctx.createRadialGradient(w / 2 - R * 0.4, h / 2 - R * 0.45, R * 0.05, w / 2, h / 2, R * 1.25)
  g.addColorStop(0, css(pal.lightMix, 0.24))
  g.addColorStop(0.45, css(pal.lightMix, 0.03))
  g.addColorStop(1, css(pal.shadeMix, 0.22))
  ctx.fillStyle = g
  ctx.fillRect(0, 0, w, h)
  ctx.restore()
  drawStitches(ctx, outline(big, thread * 1.2), { color: mix(pal.card, pal.shadeMix, 0.25), width: thread * 1.2, pal, rand: rng(id + 1), tone: 0.06, holes: false, shadow: 0.7, light: 0.7 })
}

export function drawCardBack(ctx: Ctx, w: number, pal: Palette) {
  const h = w * CARD_RATIO
  cotton(ctx, w, h, pal.card, pal, 0.09)
  const m = w * 0.055
  drawStitches(ctx, rectStitches({ x: m, y: m, w: w - 2 * m, h: h - 2 * m, r: w * 0.06 }, w * 0.056, 0.6), {
    color: mix(pal.card, pal.felt, 0.62), width: w * 0.013, pal, rand: rng(2), tone: 0.05, holes: false, shadow: 0.8,
  })
  lettering(ctx, w, h, w * 0.27, pal.felt, pal, Math.max(1.6, w * 0.021))
}

/** A single stitched shape on nothing, for buttons and patches. */
export function drawShape(ctx: Ctx, shape: Shape, size: number, pal: Palette) {
  const thread = Math.max(1.4, size * 0.07)
  const pts = place(corners(shape), size / 2, size / 2, size * 0.4)
  satin(ctx, size, size, (c) => (trace(c, pts), c.fill()), pal.card, thread, pal, 9)
  drawStitches(ctx, outline(pts, thread * 0.8), { color: mix(pal.card, pal.shadeMix, 0.25), width: thread * 0.8, pal, rand: rng(4), holes: false, twist: false, shadow: 0.5 })
}

const cache = new Map<string, string>()

function sprite(key: string, w: number, h: number, draw: (ctx: Ctx) => void): string {
  let url = cache.get(key)
  if (url === undefined) {
    const canvas = makeCanvas(w, h)
    const ctx = canvas.getContext('2d')
    if (!ctx) return ''
    draw(ctx)
    url = canvas.toDataURL('image/png')
    cache.set(key, url)
  }
  return url
}

// Cards are at most ~110 css px wide; one crisp size serves every place they appear.
const cardPx = () => Math.round(112 * Math.min(2.5, window.devicePixelRatio || 1))

export const getCardFace = (id: number, theme: Theme) => {
  const px = cardPx()
  const same = DECK[id].shape === 'whot' ? DECK.length - 1 : id // all five Whots look alike
  return sprite(`${theme}|${same}|${px}`, px, Math.round(px * CARD_RATIO), (c) => drawCardFace(c, same, px, PALETTE[theme]))
}
export const getCardBack = (theme: Theme) => {
  const px = cardPx()
  return sprite(`${theme}|back|${px}`, px, Math.round(px * CARD_RATIO), (c) => drawCardBack(c, px, PALETTE[theme]))
}
export const getShape = (shape: Shape, theme: Theme) => sprite(`${theme}|${shape}`, 120, 120, (c) => drawShape(c, shape, 120, PALETTE[theme]))

/** The lettering needs the display font; anything drawn before it loaded is thrown away. */
export async function loadCardFont() {
  try {
    await document.fonts.load('700 40px Lora', 'Whot 0123456789')
  } catch {
    // falls back to Georgia
  }
  cache.clear()
}
