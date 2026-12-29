import { patch } from '@kit/render/board'
import { rrect } from '@kit/render/hoop'
import { PALETTE, type Theme } from '@kit/render/palette'
import { css, drawStitches, mix, rng, shadow, type Ctx, type RGB, type Stitch } from '@kit/render/thread'
import { CENTRE, N, SQUARES, type Square } from '../../shared/game'

const HEM = 0.021 // binding round the edge, as a share of the board
export interface Cloth {
  outer: number
  hem: number
  cell: number
}
export function fitCloth(w: number, h: number): Cloth {
  const outer = Math.max(100, Math.min(w - 4, h - 6, 640))
  const hem = outer * HEM
  return { outer, hem, cell: (outer - 2 * hem) / N }
}

/** A quilt: cream squares, tinted ones for the bonuses, and a burgundy binding. */
export function drawWordBoard(ctx: Ctx, l: Cloth, theme: Theme) {
  const pal = PALETTE[theme]
  const { outer, hem, cell: s } = l
  const rand = rng(9)
  const cream: RGB = !pal.dark ? mix(pal.felt, pal.ring, 0.13) : pal.stuff ? mix(pal.felt, pal.shadeMix, 0.55) : [92, 73, 58]
  const [red, gold, sage, blue] = pal.seats
  const soft = !pal.dark ? 0.42 : 0.35
  const tint: Record<Square, RGB> = { '': cream, dl: mix(blue, cream, soft + 0.12), tl: mix(sage, cream, soft - 0.12), dw: mix(gold, cream, soft), tw: mix(red, cream, soft - 0.16) }

  ctx.save()
  shadow(ctx, css(pal.shadowInk, 0.35), s * 0.4, 0, s * 0.12)
  ctx.beginPath()
  rrect(ctx, 0, 0, outer, outer, hem * 1.5)
  ctx.fillStyle = css(pal.card)
  ctx.fill()
  ctx.restore()
  const bind: Stitch[] = []
  for (let i = 0; i < 60; i++) {
    const [a, b] = [((i + 0.25) / 60) * outer, ((i + 0.75) / 60) * outer]
    for (const e of [hem * 0.5, outer - hem * 0.5]) bind.push([a, e, b, e], [e, a, e, b])
  }
  drawStitches(ctx, bind, { color: mix(pal.card, pal.felt, 0.55), width: Math.max(0.8, hem * 0.16), pal, rand, holes: false, twist: false, shadow: 0.6 })

  ctx.save()
  ctx.translate(hem, hem)
  SQUARES.forEach((k, i) => patch(ctx, (i % N) * s, Math.floor(i / N) * s, s, s, tint[k], pal, rand))
  const seams: Stitch[] = []
  for (let k = 1; k < N; k++)
    for (let j = 0; j < N * 2; j++) {
      const [a, b] = [((j + 0.2) * s) / 2, ((j + 0.75) * s) / 2]
      seams.push([a, k * s, b, k * s], [k * s, a, k * s, b])
    }
  drawStitches(ctx, seams, { color: mix(cream, pal.shadeMix, !pal.dark ? 0.32 : 0.42), width: Math.max(0.7, s * 0.04), pal, rand, holes: false, twist: false, shadow: 0.2, light: 0.4 })

  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = `700 ${s * 0.4}px 'Inter Variable', Inter, sans-serif`
  SQUARES.forEach((k, i) => {
    if (!k || i === CENTRE) return
    ctx.fillStyle = !pal.dark ? css(mix(tint[k], pal.shadeMix, 0.72)) : css(pal.lightMix, 0.82)
    ctx.fillText(k === 'dl' ? '2L' : k === 'tl' ? '3L' : k === 'dw' ? '2W' : '3W', ((i % N) + 0.5) * s, (Math.floor(i / N) + 0.53) * s)
  })
  // the centre: an eight-point quilt star
  const [x, y] = [7.5 * s, 7.5 * s]
  const star: Stitch[] = []
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4
    star.push([x + Math.cos(a) * s * 0.08, y + Math.sin(a) * s * 0.08, x + Math.cos(a) * s * 0.34, y + Math.sin(a) * s * 0.34])
  }
  drawStitches(ctx, star, { color: pal.card, width: s * 0.1, pal, rand, holes: false })
  ctx.restore()
}
