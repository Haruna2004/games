import { drawSquareBoard, patch, type SquareBoard } from '@kit/render/board'
import type { Palette, RGB } from '@kit/render/palette'
import { mix, rng, type Ctx } from '@kit/render/thread'
import { ERASER, type Line } from '../../shared/game'

export const CHALKS: { name: string; color: string }[] = [
  { name: 'White', color: '#f7f3e8' },
  { name: 'Yellow', color: '#f5d76a' },
  { name: 'Orange', color: '#f0a05a' },
  { name: 'Red', color: '#ea7466' },
  { name: 'Pink', color: '#f0a8c0' },
  { name: 'Blue', color: '#8fbfe8' },
  { name: 'Green', color: '#9bcf8f' },
  { name: 'Brown', color: '#b98a64' },
]
const WIDTH = [9, 20, 46]
const RUB = [36, 70, 130]
/** Drawings live on a square this many pixels wide, whatever the screen. */
export const FULL = 1000

const cloth = (pal: Palette): RGB => (pal.stuff ? mix(pal.ink, pal.shadeMix, pal.dark ? 0.35 : 0.1) : pal.dark ? [44, 56, 51] : [66, 84, 76])

/** Dark tailor's cloth in the hoop. */
export const drawSlate = (ctx: Ctx, l: SquareBoard, pal: Palette) =>
  drawSquareBoard(ctx, l, pal, () => patch(ctx, -l.size * 0.02, -l.size * 0.02, l.size * 1.04, l.size * 1.04, cloth(pal), pal, rng(5)))

/** Draws `line` from its point number `from` on. Lines are solid, so going over the last bit twice doesn't show. */
export function drawLine(ctx: Ctx, line: Line, from = 0) {
  const { p } = line
  const n = p.length / 2
  ctx.globalCompositeOperation = line.c === ERASER ? 'destination-out' : 'source-over'
  ctx.strokeStyle = ctx.fillStyle = CHALKS[line.c]?.color ?? '#000'
  ctx.lineWidth = (line.c === ERASER ? RUB : WIDTH)[line.w]
  ctx.lineCap = ctx.lineJoin = 'round'
  if (n === 1) {
    ctx.beginPath()
    ctx.arc(p[0], p[1], ctx.lineWidth / 2, 0, 7)
    return ctx.fill()
  }
  const x = (i: number) => p[i * 2]
  const y = (i: number) => p[i * 2 + 1]
  const i0 = Math.max(0, from - 2)
  ctx.beginPath()
  if (i0 === 0) ctx.moveTo(x(0), y(0))
  else ctx.moveTo((x(i0) + x(i0 + 1)) / 2, (y(i0) + y(i0 + 1)) / 2)
  // curves through the middles, so quick strokes stay round
  for (let i = i0 + 1; i < n - 1; i++) ctx.quadraticCurveTo(x(i), y(i), (x(i) + x(i + 1)) / 2, (y(i) + y(i + 1)) / 2)
  ctx.lineTo(x(n - 1), y(n - 1))
  ctx.stroke()
}

let grain = ''
/** Chalk catches on the weave: this goes over the drawing as a mask. */
export function chalkGrain() {
  if (grain) return grain
  const S = 220
  const c = Object.assign(document.createElement('canvas'), { width: S, height: S })
  const ctx = c.getContext('2d')!
  const img = ctx.createImageData(S, S)
  const rand = rng(11)
  for (let i = 0; i < S * S; i++) {
    const [x, y] = [i % S, Math.floor(i / S)]
    const thread = (x % 4 < 1 ? 0.24 : 0) + (y % 4 < 1 ? 0.24 : 0)
    img.data[i * 4 + 3] = 255 * Math.min(1, Math.max(0.12, 1.06 - thread - rand() ** 3 * 0.75))
  }
  ctx.putImageData(img, 0, 0)
  return (grain = `url(${c.toDataURL()})`)
}
