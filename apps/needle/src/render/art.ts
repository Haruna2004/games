import type { Palette, Theme } from '@kit/render/palette'
import { css, drawStitches, mix, rng, type Ctx, type Stitch } from '@kit/render/thread'
import { WIDE, type State } from '../../shared/game'
import { HOLES, PATTERN_IDS, type PatternId, type Pt } from '../../shared/patterns'

/** Every shape has its own thread. */
export const threadOf = (id: PatternId, pal: Palette) => pal.seats[PATTERN_IDS.indexOf(id) % pal.seats.length]

/** The way to go: a soft chalk band with a hole at every stitch. */
export function drawPattern(ctx: Ctx, id: PatternId, S: number, pal: Palette, theme: Theme, band = true) {
  const mark = theme === 'dark' ? ([244, 230, 208] as const) : pal.ink
  const k = S / 1000
  const h = HOLES[id]
  const path = () => {
    ctx.beginPath()
    h.forEach(([x, y], i) => (i ? ctx.lineTo(x * k, y * k) : ctx.moveTo(x * k, y * k)))
  }
  ctx.lineCap = ctx.lineJoin = 'round'
  if (band) {
    path()
    ctx.lineWidth = WIDE * 2 * k
    ctx.strokeStyle = css(threadOf(id, pal), theme === 'dark' ? 0.22 : 0.13)
    ctx.stroke()
  }
  path()
  ctx.setLineDash([S * 0.012, S * 0.014])
  ctx.lineWidth = Math.max(1.2, S * 0.0045)
  ctx.strokeStyle = css(mark, 0.45)
  ctx.stroke()
  ctx.setLineDash([])
  for (const [x, y] of h) {
    ctx.beginPath()
    ctx.arc(x * k, y * k, Math.max(1.8, S * 0.0085), 0, 7)
    ctx.fillStyle = css(mark, 0.62)
    ctx.fill()
  }
}

/** What's sewn so far, wobbles and all. */
export function drawSewn(ctx: Ctx, id: PatternId, bends: State['bends'], S: number, pal: Palette, width = 0.021) {
  const k = S / 1000
  const h = HOLES[id]
  const stitches = bends.flatMap((bend, i): Stitch[] => {
    const [a, b] = [h[i], h[i + 1]]
    const mid = bend ?? b
    const back = bend ?? a
    // each dips into its holes, so neighbours never pile up
    const dip = (from: Pt, to: Pt) => {
      const t = 11 / (Math.hypot(to[0] - from[0], to[1] - from[1]) || 1)
      return [(from[0] + (to[0] - from[0]) * t) * k, (from[1] + (to[1] - from[1]) * t) * k] as const
    }
    return bend ? [[...dip(a, mid), bend[0] * k, bend[1] * k], [bend[0] * k, bend[1] * k, ...dip(b, back)]] : [[...dip(a, b), ...dip(b, a)]]
  })
  drawStitches(ctx, stitches, { color: threadOf(id, pal), width: S * width, pal, rand: rng(3), twist: true })
}

/** The needle, point at `tip`, with the thread running back to the last hole. */
export function drawNeedle(ctx: Ctx, id: PatternId, tip: Pt, last: Pt, off: boolean, S: number, pal: Palette) {
  const k = S / 1000
  const [x, y] = [tip[0] * k, tip[1] * k]
  const L = S * 0.2
  const lean = -0.72 // up and to the right
  const [ex, ey] = [x + Math.cos(lean) * L * 0.9, y + Math.sin(lean) * L * 0.9]
  const color = off ? pal.seats[0] : threadOf(id, pal)
  ctx.lineCap = 'round'
  const thread = (w: number, c: string, d = 0) => {
    ctx.beginPath()
    ctx.moveTo(last[0] * k + d, last[1] * k + d)
    ctx.quadraticCurveTo((last[0] * k + ex) / 2 + S * 0.03 + d, Math.max(last[1] * k, ey) + S * 0.05 + d, ex + d, ey + d)
    ctx.lineWidth = w
    ctx.strokeStyle = c
    ctx.stroke()
  }
  thread(S * 0.013, css(pal.shadowInk, 0.22), S * 0.008)
  thread(S * 0.013, css(mix(color, pal.shadeMix, 0.25)))
  thread(S * 0.008, css(mix(color, pal.lightMix, 0.2)))

  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(lean)
  const shape = () => {
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.quadraticCurveTo(L * 0.35, -S * 0.0085, L * 0.93, -S * 0.0085)
    ctx.quadraticCurveTo(L * 1.02, 0, L * 0.93, S * 0.0085)
    ctx.quadraticCurveTo(L * 0.35, S * 0.0085, 0, 0)
  }
  ctx.save()
  ctx.translate(S * 0.012, S * 0.016)
  shape()
  ctx.fillStyle = css(pal.shadowInk, 0.28)
  ctx.fill()
  ctx.restore()
  shape()
  const g = ctx.createLinearGradient(0, -S * 0.009, 0, S * 0.009)
  g.addColorStop(0, '#f4f4f2')
  g.addColorStop(0.45, '#c4c6c8')
  g.addColorStop(1, '#7e8286')
  ctx.fillStyle = g
  ctx.fill()
  ctx.beginPath()
  ctx.ellipse(L * 0.9, 0, S * 0.013, S * 0.0038, 0, 0, 7)
  ctx.fillStyle = css(pal.shadeMix, 0.75)
  ctx.fill()
  ctx.restore()

  // where the point is
  ctx.beginPath()
  ctx.arc(x, y, S * 0.017, 0, 7)
  ctx.lineWidth = S * 0.0055
  ctx.strokeStyle = css(color, 0.9)
  ctx.stroke()
}
