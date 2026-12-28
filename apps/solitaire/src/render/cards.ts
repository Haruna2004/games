// Playing cards: cream cotton, red or navy satin.
import { cotton, makeCanvas, satin, satinSheet } from '@kit/render/cloth'
import { rrect } from '@kit/render/hoop'
import { PALETTE, type Palette, type RGB, type Theme } from '@kit/render/palette'
import { drawStitches, mix, rng, type Ctx, type Stitch } from '@kit/render/thread'
import { isRed, rank, suit, type Card } from '../../shared/game'

export const CARD_RATIO = 1.42 // height / width
const RED: RGB = [186, 48, 52]
const NAVY: RGB = [44, 54, 88]
export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K']
export const SUITS = ['spades', 'hearts', 'clubs', 'diamonds']

// each in a box from -1 to 1
const PIPS = [
  'M0 -1C.3 -.55 .95 -.2 .95 .28C.95 .7 .42 .85 .12 .5C.14 .75 .25 .9 .42 1H-.42C-.25 .9 -.14 .75 -.12 .5C-.42 .85 -.95 .7 -.95 .28C-.95 -.2 -.3 -.55 0 -1Z',
  'M0 .95C-.35 .5 -1 .1 -1 -.4C-1 -.98 -.25 -1.06 0 -.5C.25 -1.06 1 -.98 1 -.4C1 .1 .35 .5 0 .95Z',
  'M.1 .3C.14 .65 .25 .88 .42 1H-.42C-.25 .88 -.14 .65 -.1 .3C-.42 .68 -1 .48 -1 .06C-1 -.33 -.62 -.48 -.34 -.36C-.6 -.7 -.35 -1 0 -1C.35 -1 .6 -.7 .34 -.36C.62 -.48 1 -.33 1 .06C1 .48 .42 .68 .1 .3Z',
  'M0 -1C.2 -.6 .48 -.25 .8 0C.48 .25 .2 .6 0 1C-.2 .6 -.48 .25 -.8 0C-.48 -.25 -.2 -.6 0 -1Z',
]
export function pip(c: Ctx, s: number, x: number, y: number, r: number) {
  const p = new Path2D()
  p.addPath(new Path2D(PIPS[s]), new DOMMatrix([r, 0, 0, r, x, y]))
  c.fill(p)
}

// the thread is the same on half the pack, and slow to draw
const sheets = new Map<string, HTMLCanvasElement>()
const sheet = (w: number, h: number, color: RGB, thread: number, pal: Palette) => {
  const key = `${w}|${color}|${thread}|${pal.shadowAlpha}`
  if (!sheets.has(key)) sheets.set(key, satinSheet(w, h, color, thread, pal, 5))
  return sheets.get(key)!
}

export function drawFace(ctx: Ctx, card: Card, w: number, pal: Palette) {
  const h = Math.round(w * CARD_RATIO)
  cotton(ctx, w, h, pal.felt, pal, 0.045, w * 0.1)
  const color = isRed(card) ? RED : NAVY
  const name = RANKS[rank(card)]
  const small = Math.max(1.4, w * 0.022)
  const big = Math.max(1.8, w * 0.032)
  const text = (c: Ctx, size: number, x: number, y: number, align: CanvasTextAlign) => {
    c.font = `700 ${size}px Lora, Georgia, serif`
    c.textAlign = align
    c.fillText(name, x, y)
    c.lineWidth = size * 0.03
    c.strokeText(name, x, y)
  }
  // the corner is all you see of most cards, so it's big
  satin(ctx, w, h, (c) => {
    text(c, w * (name === '10' ? 0.34 : 0.38), w * 0.08, w * 0.37, 'left')
    pip(c, suit(card), w * 0.79, w * 0.24, w * 0.13)
  }, color, small, pal, 5, sheet(w, h, color, small, pal))
  satin(ctx, w, h, (c) => pip(c, suit(card), w * 0.5, h * 0.66, w * (rank(card) > 9 ? 0.3 : 0.27)), color, big, pal, 5, sheet(w, h, color, big, pal))
  if (rank(card) > 9) satin(ctx, w, h, (c) => ((c.font = `700 ${w * 0.32}px Lora, Georgia, serif`), (c.textAlign = 'center'), c.fillText(name, w * 0.5, h * 0.66 + w * 0.1)), pal.felt, small, pal, 5, sheet(w, h, pal.felt, small, pal))
}

export function drawBack(ctx: Ctx, w: number, pal: Palette) {
  const h = Math.round(w * CARD_RATIO)
  const cloth: RGB = [62, 104, 98]
  cotton(ctx, w, h, cloth, pal, 0.09, w * 0.1)
  const lines: Stitch[] = []
  const m = w * 0.1
  const cols = 4
  const step = (w - 2 * m) / cols
  const rows = Math.round((h - 2 * m) / step)
  const sy = (h - 2 * m) / rows
  // little crosses, like a sampler
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const [x, y, d] = [m + (c + 0.5) * step, m + (r + 0.5) * sy, step * 0.27]
      lines.push([x - d, y - d, x + d, y + d], [x + d, y - d, x - d, y + d])
    }
  drawStitches(ctx, lines, { color: mix(cloth, pal.felt, 0.72), width: w * 0.034, pal, rand: rng(6), holes: false, shadow: 0.7 })
}

/** Where a pile goes: a chalk outline, with a suit for the homes. */
export function drawSpot(ctx: Ctx, s: number, w: number, pal: Palette) {
  const h = Math.round(w * CARD_RATIO)
  ctx.globalAlpha = 0.55
  ctx.beginPath()
  rrect(ctx, w * 0.03, w * 0.03, w * 0.94, h - w * 0.06, w * 0.1)
  ctx.lineWidth = w * 0.022
  ctx.setLineDash([w * 0.08, w * 0.06])
  ctx.strokeStyle = `rgb(${pal.ring})`
  ctx.stroke()
  ctx.globalAlpha = 0.32
  ctx.fillStyle = `rgb(${pal.ring})`
  if (s >= 0) pip(ctx, s, w / 2, h / 2, w * 0.26)
  if (s === -2) {
    ctx.beginPath()
    ctx.setLineDash([w * 0.09, w * 0.07])
    ctx.lineWidth = w * 0.05
    ctx.strokeStyle = `rgb(${pal.ring})`
    ctx.lineCap = 'round'
    ctx.arc(w / 2, h / 2, w * 0.22, 0.5, 5.6)
    ctx.stroke()
  }
}

const cache = new Map<string, string>()
/** 0 to 51, 'back', or a spot: 's-1' plain, 's-2' go round again, 's0' to 's3' a home. */
export function cardSprite(what: Card | string, theme: Theme, css: number): string {
  const px = Math.round(css * Math.min(3, window.devicePixelRatio || 1))
  const key = `${what}|${theme}|${px}`
  let url = cache.get(key)
  if (!url) {
    const c = makeCanvas(px, Math.round(px * CARD_RATIO))
    const ctx = c.getContext('2d')!
    if (what === 'back') drawBack(ctx, px, PALETTE[theme])
    else if (typeof what === 'string') drawSpot(ctx, Number(what.slice(1)), px, PALETTE[theme])
    else drawFace(ctx, what, px, PALETTE[theme])
    url = c.toDataURL()
    c.width = 0
    if (cache.size > 150) cache.clear()
    cache.set(key, url)
  }
  return url
}
