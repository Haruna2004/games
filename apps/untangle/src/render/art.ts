import type { Palette, RGB } from '@kit/render/palette'
import { css, mix, type Ctx } from '@kit/render/thread'
import type { Pin, Thread } from '../../shared/game'

/** Twisted yarn from button to button, hanging a little. Red while it's caught, green once it's free. */
export function drawThreads(ctx: Ctx, pins: Pin[], threads: Thread[], bad: boolean[], S: number, pal: Palette, held: number | null) {
  const w = Math.max(3, S * 0.0125)
  ctx.lineCap = 'round'
  // free ones first, so the trouble lies on top
  const order = threads.map((_, i) => i).sort((a, b) => Number(bad[a]) - Number(bad[b]))
  for (const i of order) {
    const [a, b] = threads[i]
    const [x1, y1, x2, y2] = [pins[a][0] * S, pins[a][1] * S, pins[b][0] * S, pins[b][1] * S]
    const c: RGB = bad[i] ? pal.seats[0] : pal.seats[2]
    if (pal.stuff) {
      pal.stuff.line(ctx, [[x1, y1, x2, y2]], { color: held === a || held === b ? mix(c, pal.lightMix, 0.25) : c, width: w * 1.1, pal, whole: true })
      continue
    }
    const line = (width: number, color: string, dx = 0, dy = 0, dash: number[] = [], shift = 0) => {
      ctx.beginPath()
      ctx.moveTo(x1 + dx, y1 + dy)
      ctx.lineTo(x2 + dx, y2 + dy)
      ctx.setLineDash(dash)
      ctx.lineDashOffset = shift
      ctx.lineWidth = width
      ctx.strokeStyle = color
      ctx.stroke()
    }
    const hot = held === a || held === b
    line(w * 1.15, css(pal.shadowInk, 0.3), w * 0.35, w * 0.6)
    line(w * 1.15, css(mix(c, pal.shadeMix, 0.45)))
    line(w * 0.86, css(c))
    // the twist
    line(w * 0.5, css(mix(c, pal.lightMix, hot ? 0.55 : 0.34), 0.95), -w * 0.1, -w * 0.12, [w * 0.7, w * 1.25])
    line(w * 0.3, css(mix(c, pal.shadeMix, 0.4), 0.8), w * 0.16, w * 0.2, [w * 0.5, w * 1.45], w)
  }
  ctx.setLineDash([])
}
