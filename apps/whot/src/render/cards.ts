// Embroidered Whot cards: cream cotton with burgundy satin stitch, after the classic deck.
// Each face is drawn once per theme and cached as an image URL.
import { DECK, type Shape } from '../../shared/game'
import { lookFont } from '@look'
import { rectStitches } from './table'
import { PALETTE, type Palette, type RGB, type Theme } from '@kit/render/palette'
import { cotton, makeCanvas, outline, satin, satinSheet, type Pt } from '@kit/render/cloth'
import { css, drawStitches, mix, rng, type Ctx } from '@kit/render/thread'

export const CARD_RATIO = 1.5 // height / width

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
    c.font = `700 ${size}px ${pal.font}`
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

// The blank card and its two threads are the same on every face, and take most of the drawing time.
const parts = new Map<string, HTMLCanvasElement>()
function part(key: string, make: () => HTMLCanvasElement) {
  let c = parts.get(key)
  if (!c) parts.set(key, (c = make()))
  return c
}
const blank = (w: number, h: number, pal: Palette) => {
  const c = makeCanvas(w, h)
  cotton(c.getContext('2d')!, w, h, pal.felt, pal, 0.05)
  return c
}

export function drawCardFace(ctx: Ctx, id: number, w: number, pal: Palette) {
  const h = w * CARD_RATIO
  const card = DECK[id]
  const thread = Math.max(1.6, w * 0.021)
  const key = `${pal.look}|${pal.card}|${pal.felt}|${w}`
  ctx.drawImage(part(`${key}|blank`, () => blank(w, h, pal)), 0, 0)
  const sheet = (k: number) => part(`${key}|${k}`, () => satinSheet(w, h, pal.card, thread * k, pal, 3))

  // index in two corners, the second upside down
  const size = w * (card.n > 9 ? 0.245 : 0.29)
  const cx = w * (card.n > 9 ? 0.175 : 0.155)
  const small = w * 0.068
  const index = (c: Ctx) => {
    c.font = `700 ${size}px ${pal.font}`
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
  satin(ctx, w, h, index, pal.card, thread * 0.85, pal, 3, sheet(0.85))

  if (card.shape === 'whot') return lettering(ctx, w, h, w * 0.27, pal.card, pal, thread)

  const R = w * 0.315
  const big = place(corners(card.shape), w / 2, h / 2, R)
  satin(ctx, w, h, (c) => (trace(c, big), c.fill()), pal.card, thread * 1.25, pal, 3, sheet(1.25))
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
    canvas.width = 0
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

/**
 * Draws the rest of the deck while nothing else is going on, a card at a time, so none has to be
 * drawn at the moment it's played. Returns a stop function.
 */
export function drawAhead(theme: Theme): () => void {
  const px = cardPx()
  const h = Math.round(px * CARD_RATIO)
  let stopped = false
  let id = 0
  const later = (f: () => void) => setTimeout(() => ('requestIdleCallback' in window ? requestIdleCallback(f, { timeout: 1000 }) : f()), 60)
  const next = () => {
    while (id < DECK.length && cache.has(`${theme}|${id}|${px}`)) id++
    // of the five Whots only the last is ever drawn
    while (DECK[id]?.shape === 'whot' && id < DECK.length - 1) id++
    if (stopped || id >= DECK.length || cache.has(`${theme}|${id}|${px}`)) return
    const key = `${theme}|${id}|${px}`
    const canvas = makeCanvas(px, h)
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    drawCardFace(ctx, id, px, PALETTE[theme])
    // packed away from the main thread, unlike toDataURL
    canvas.toBlob((blob) => {
      canvas.width = 0
      if (blob && !cache.has(key)) cache.set(key, URL.createObjectURL(blob))
      id++
      later(next)
    }, 'image/png')
  }
  later(next)
  return () => {
    stopped = true
  }
}

/** The lettering needs the display font; anything drawn before it loaded is thrown away. */
export async function loadCardFont() {
  try {
    await document.fonts.load(`700 40px ${lookFont()}`, 'Whot 0123456789')
  } catch {
    // falls back to Georgia
  }
  cache.clear()
}
