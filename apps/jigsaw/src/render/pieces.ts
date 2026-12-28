// Cuts an embroidered picture into pieces that really interlock.
import { PALETTE, type Theme } from '@kit/render/palette'
import { css, rng, type Ctx } from '@kit/render/thread'

export const PAD = 0.27 // room for the tabs round each piece, as a share of it

interface Cut {
  out: 1 | -1
  shift: number // the tab isn't always in the middle
  lean: number
}
/** Every inner edge once: [below piece p, right of piece p]. */
export function cutEdges(n: number, seed: number) {
  const rand = rng(seed)
  const edge = (): Cut => ({ out: rand() < 0.5 ? 1 : -1, shift: (rand() - 0.5) * 0.12, lean: (rand() - 0.5) * 0.05 })
  return Array.from({ length: n * n }, () => [edge(), edge()] as const)
}
type Cuts = ReturnType<typeof cutEdges>

/** One side from (0,0) to (1,0), with its tab towards negative y when `out` is 1. */
function side(add: (pts: [number, number][]) => void, cut: Cut | null, back: boolean) {
  if (!cut) return add([[1, 0]])
  const c = 0.5 + (back ? -cut.shift : cut.shift)
  const lean = back ? -cut.lean : cut.lean
  const h = cut.out * (back ? -1 : 1) * -0.23
  add([[c * 0.55, -h * 0.1], [c - 0.05, h * 0.02], [c - 0.085, h * 0.18]])
  add([[c - 0.11 + lean, h * 0.4], [c - 0.17 + lean, h * 0.98], [c + lean, h]])
  add([[c + 0.17 + lean, h * 0.98], [c + 0.11 + lean, h * 0.4], [c + 0.085, h * 0.18]])
  add([[c + 0.05, h * 0.02], [1 - (1 - c) * 0.55, -h * 0.1], [1, 0]])
}

export function piecePath(p: number, n: number, cuts: Cuts, s: number, ox: number, oy: number): Path2D {
  const path = new Path2D()
  const [c, r] = [p % n, Math.floor(p / n)]
  path.moveTo(ox, oy)
  // top, right, bottom, left: each turned a quarter from the last
  const sides: [Cut | null, boolean, (x: number, y: number) => [number, number]][] = [
    [r ? cuts[p - n][0] : null, false, (x, y) => [x, y]],
    [c < n - 1 ? cuts[p][1] : null, false, (x, y) => [1 - y, x]],
    [r < n - 1 ? cuts[p][0] : null, true, (x, y) => [1 - x, 1 - y]],
    [c ? cuts[p - 1][1] : null, true, (x, y) => [y, 1 - x]],
  ]
  for (const [cut, back, turn] of sides)
    side((pts) => {
      const q = pts.map(([x, y]) => turn(x, y).map((v, i) => (i ? oy : ox) + v * s)).flat()
      if (q.length === 2) path.lineTo(q[0], q[1])
      else path.bezierCurveTo(q[0], q[1], q[2], q[3], q[4], q[5])
    }, cut, back)
  path.closePath()
  return path
}

export function drawPuzzlePiece(ctx: Ctx, img: CanvasImageSource & { width: number }, p: number, n: number, cuts: Cuts, s: number, theme: Theme) {
  const pad = PAD * s
  const pal = PALETTE[theme]
  const path = piecePath(p, n, cuts, s, pad, pad)
  ctx.save()
  ctx.shadowColor = css(pal.shadowInk, 0.55)
  ctx.shadowBlur = s * 0.06
  ctx.shadowOffsetY = s * 0.03
  ctx.fillStyle = '#000'
  ctx.fill(path)
  ctx.restore()
  ctx.save()
  ctx.clip(path)
  const k = img.width / (n * s) // picture pixels in one of ours
  const [x, y] = [(p % n) * s - pad, Math.floor(p / n) * s - pad]
  const full = s + 2 * pad
  ctx.drawImage(img, x * k, y * k, full * k, full * k, 0, 0, full, full)
  // a raised edge: light from the top left, and a dark seam
  ctx.lineWidth = s * 0.055
  ctx.strokeStyle = css(pal.shadeMix, 0.34)
  ctx.save()
  ctx.translate(-s * 0.018, -s * 0.018)
  ctx.stroke(path)
  ctx.restore()
  ctx.strokeStyle = css(pal.lightMix, 0.4)
  ctx.translate(s * 0.02, s * 0.02)
  ctx.stroke(path)
  ctx.restore()
  ctx.lineWidth = Math.max(0.8, s * 0.012)
  ctx.strokeStyle = css(pal.shadeMix, 0.55)
  ctx.stroke(path)
}
