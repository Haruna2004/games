// A patchwork of 100 squares with rope ladders and satin snakes sewn on top.
import { drawSquareBoard, patch, type SquareBoard } from '@kit/render/board'
import { makeCanvas, type Pt } from '@kit/render/cloth'
import { PALETTE, type Palette, type RGB, type Theme } from '@kit/render/palette'
import { css, drawStitches, mix, rng, shadow, type Ctx, type Stitch } from '@kit/render/thread'
import { LADDERS, LAST, SNAKES } from '../../shared/game'

/** Column and row on screen, 1 at the bottom left, back and forth up to 100. */
export function cellOf(n: number): readonly [number, number] {
  const row = Math.floor((n - 1) / 10)
  const k = (n - 1) % 10
  return [row % 2 ? 9 - k : k, 9 - row]
}

export function drawSnakesBoard(ctx: Ctx, l: SquareBoard, theme: Theme) {
  const pal = PALETTE[theme]
  const s = l.size / 10
  const rand = rng(52)
  const cream = !pal.dark ? pal.felt : mix(pal.felt, pal.shadeMix, 0.18)
  drawSquareBoard(ctx, l, pal, () => {
    for (let n = 1; n <= LAST; n++) {
      const [c, r] = cellOf(n)
      const tint = mix(pal.seats[(r * 3 + (c >> 1)) % 4], cream, n === LAST ? 0.2 : 0.7)
      patch(ctx, c * s, r * s, s, s, n === LAST ? mix(pal.seats[1], cream, 0.25) : (c + r) % 2 ? tint : cream, pal, rand)
    }
    const seams: Stitch[] = []
    for (let k = 1; k < 10; k++)
      for (let j = 0; j < 30; j++) seams.push([((j + 0.2) * s) / 3, k * s, ((j + 0.8) * s) / 3, k * s], [k * s, ((j + 0.2) * s) / 3, k * s, ((j + 0.8) * s) / 3])
    drawStitches(ctx, seams, { color: mix(pal.ring, pal.shadeMix, 0.05), width: Math.max(0.7, s * 0.035), pal, rand, holes: false, twist: false, shadow: 0.4, light: 0.6 })
    ctx.font = `650 ${s * 0.27}px 'Inter Variable', Inter, sans-serif`
    ctx.fillStyle = css(mix(pal.ring, pal.shadeMix, 0.72))
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    for (let n = 1; n <= LAST; n++) ctx.fillText(String(n), (cellOf(n)[0] + 0.07) * s, (cellOf(n)[1] + 0.08) * s)

    const mid = (n: number): Pt => [(cellOf(n)[0] + 0.5) * s, (cellOf(n)[1] + 0.54) * s]
    for (const [a, b] of Object.entries(LADDERS)) drawLadder(ctx, mid(Number(a)), mid(b), s, pal, rand)
    Object.entries(SNAKES).forEach(([a, b], i) => drawSnake(ctx, mid(Number(a)), mid(b), s, pal, i))
  })
}

export function drawLadder(ctx: Ctx, a: Pt, b: Pt, s: number, pal: Palette, rand: () => number) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1])
  const [dx, dy] = [(b[0] - a[0]) / len, (b[1] - a[1]) / len]
  const half = s * 0.2
  const at = (along: number, side: number): Pt => [a[0] + dx * along - dy * side, a[1] + dy * along + dx * side]
  const rungs: Stitch[] = []
  const rails: Stitch[] = []
  const n = Math.max(3, Math.round(len / (s * 0.42)))
  for (let i = 0; i < n; i++) rungs.push([...at(((i + 0.5) / n) * len, -half), ...at(((i + 0.5) / n) * len, half)])
  const k = Math.round(len / (s * 0.3))
  for (let i = 0; i < k; i++) for (const side of [-half, half]) rails.push([...at((i / k) * len, side), ...at(((i + 1.05) / k) * len, side)])
  const rope = mix(pal.wood, pal.woodDark, 0.12)
  drawStitches(ctx, rungs, { color: mix(rope, pal.woodLight, 0.35), width: s * 0.09, pal, rand, holes: false, shadow: 1.2 })
  drawStitches(ctx, rails, { color: rope, width: s * 0.115, pal, rand, holes: false, shadow: 1.3 })
}

export function drawSnake(ctx: Ctx, head: Pt, tail: Pt, s: number, pal: Palette, i: number) {
  const base: RGB = pal.seats[[2, 0, 3, 1][i % 4]]
  const band = mix(base, i % 4 === 3 ? pal.card : pal.lightMix, i % 4 === 3 ? 0.55 : 0.5)
  const len = Math.hypot(tail[0] - head[0], tail[1] - head[1])
  const [dx, dy] = [(tail[0] - head[0]) / len, (tail[1] - head[1]) / len]
  const waves = Math.max(1, Math.round(len / (s * 2.6)))
  const swing = Math.min(s * 0.42, len * 0.13) * (i % 2 ? -1 : 1)
  // straight out of the head, wavy after, still at the tail
  const spine = (t: number): Pt => {
    const off = Math.sin(t * Math.PI * 2 * waves) * swing * Math.min(1, t * 5) * (1 - t * 0.35)
    return [head[0] + dx * len * t - dy * off, head[1] + dy * len * t + dx * off]
  }
  const girth = (t: number) => s * 0.135 * (t < 0.62 ? 1 : 1 - ((t - 0.62) / 0.38) * 0.82)
  const steps = Math.round(len / (s * 0.012))
  const pts = Array.from({ length: steps + 1 }, (_, k) => spine(k / steps))

  if (pal.stuff) return drawWholeSnake(ctx, pts, girth, base, band, s, pal, i)

  // padding under the stitches, and its shadow
  ctx.save()
  shadow(ctx, css(pal.shadowInk, 0.5), s * 0.09, s * 0.03, s * 0.06)
  ctx.strokeStyle = css(mix(base, pal.shadeMix, 0.35))
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.lineWidth = s * 0.2
  ctx.beginPath()
  pts.slice(0, Math.round(steps * 0.86)).forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
  ctx.stroke()
  ctx.restore()

  // satin across the body, in stripes
  const rand = rng(60 + i)
  const thread = Math.max(1, s * 0.05)
  let gone = 0
  let next = 0
  const groups: [Stitch[], Stitch[]] = [[], []]
  for (let k = 1; k < pts.length - 1; k++) {
    const [p, q] = [pts[k - 1], pts[k + 1]]
    gone += Math.hypot(pts[k][0] - p[0], pts[k][1] - p[1])
    if (gone < next) continue
    next = gone + thread * 0.6
    const d = Math.hypot(q[0] - p[0], q[1] - p[1])
    const w = girth(k / steps)
    const [nx, ny] = [(-(q[1] - p[1]) / d) * w, ((q[0] - p[0]) / d) * w]
    groups[gone % (s * 0.62) < s * 0.16 ? 1 : 0].push([pts[k][0] - nx, pts[k][1] - ny, pts[k][0] + nx, pts[k][1] + ny])
  }
  const o = { width: thread, pal, rand, holes: false, twist: false, shadow: 0.35, edge: 0.7 }
  drawStitches(ctx, groups[0], { ...o, color: base })
  drawStitches(ctx, groups[1], { ...o, color: band })

  // head: looking back the way it will send you from
  const look = spine(0.03)
  const turn = Math.atan2(head[1] - look[1], head[0] - look[0])
  ctx.save()
  ctx.translate(head[0], head[1])
  ctx.rotate(turn)
  drawStitches(ctx, [[s * 0.24, 0, s * 0.37, 0], [s * 0.37, 0, s * 0.44, -s * 0.06], [s * 0.37, 0, s * 0.44, s * 0.06]], { color: i % 4 === 1 ? pal.ink : pal.seats[0], width: s * 0.034, pal, rand, holes: false, twist: false })
  ctx.save()
  shadow(ctx, css(pal.shadowInk, 0.5), s * 0.07, s * 0.02, s * 0.04)
  ctx.fillStyle = css(mix(base, pal.shadeMix, 0.3))
  ctx.beginPath()
  ctx.ellipse(s * 0.05, 0, s * 0.24, s * 0.19, 0, 0, 7)
  ctx.fill()
  ctx.restore()
  const face: Stitch[] = []
  for (let x = -0.17; x <= 0.271; x += 0.031) {
    const h = 0.185 * Math.sqrt(Math.max(0, 1 - ((x - 0.05) / 0.235) ** 2))
    face.push([x * s, -h * s, x * s, h * s])
  }
  drawStitches(ctx, face, { ...o, color: mix(base, pal.lightMix, 0.06) })
  for (const y of [-0.09, 0.09]) {
    ctx.fillStyle = css(pal.felt)
    ctx.beginPath()
    ctx.arc(s * 0.1, y * s, s * 0.056, 0, 7)
    ctx.fill()
    ctx.fillStyle = css(pal.ink)
    ctx.beginPath()
    ctx.arc(s * 0.115, y * s, s * 0.03, 0, 7)
    ctx.fill()
  }
  ctx.restore()
}

/** In other materials: the body in one piece, bands laid over it, then the head. */
function drawWholeSnake(ctx: Ctx, pts: Pt[], girth: (t: number) => number, base: RGB, band: RGB, s: number, pal: Palette, i: number) {
  const n = pts.length - 1
  const pad = s * 0.5
  const [x0, y0] = [Math.min(...pts.map((p) => p[0])) - pad, Math.min(...pts.map((p) => p[1])) - pad]
  const w = Math.max(...pts.map((p) => p[0])) + pad - x0
  const h = Math.max(...pts.map((p) => p[1])) + pad - y0
  const k = ctx.getTransform().a || 1
  // materials cut shapes on a sheet of their own, measured in its pixels
  const cut = (paint: (c: Ctx) => void, color: RGB, scale = 1) => {
    const sheet = makeCanvas(Math.ceil(w * k), Math.ceil(h * k))
    const c = sheet.getContext('2d')!
    const depth = Math.max(60, s * k * 1.6) * scale // thickness follows the snake, not the sheet
    const fit = sheet.width / depth
    c.scale(fit, fit)
    pal.stuff!.solid(c, sheet.width / fit, sheet.height / fit, (g) => {
      g.save()
      g.scale(k / fit, k / fit)
      g.translate(-x0, -y0)
      paint(g)
      g.restore()
    }, color, pal)
    ctx.drawImage(sheet, x0, y0, sheet.width / k, sheet.height / k)
    sheet.width = 0
  }
  const [hx, hy] = pts[0]
  const look = pts[Math.round(n * 0.03)]
  const turn = Math.atan2(hy - look[1], hx - look[0])
  const run = (c: Ctx, from: number, to: number, fat = 1) => {
    for (let j = from; j < to; j++) {
      c.beginPath()
      c.lineCap = 'round'
      c.lineWidth = girth(j / n) * 2 * fat
      c.moveTo(...pts[j])
      c.lineTo(...pts[j + 1])
      c.stroke()
    }
  }
  drawStitches(ctx, [[s * 0.24, 0, s * 0.37, 0], [s * 0.37, 0, s * 0.44, -s * 0.06], [s * 0.37, 0, s * 0.44, s * 0.06]].map(([a, b, c, d]) => [hx + Math.cos(turn) * a - Math.sin(turn) * b, hy + Math.sin(turn) * a + Math.cos(turn) * b, hx + Math.cos(turn) * c - Math.sin(turn) * d, hy + Math.sin(turn) * c + Math.cos(turn) * d] as const), { color: i % 4 === 1 ? pal.ink : pal.seats[0], width: s * 0.045, pal, holes: false })
  cut((c) => run(c, 0, n), base)
  ctx.save()
  ctx.lineCap = 'butt'
  const every = Math.round((n * s * 0.62) / Math.max(1, pts.slice(1).reduce((d, p, j) => d + Math.hypot(p[0] - pts[j][0], p[1] - pts[j][1]), 0)))
  for (let j = Math.round(every * 0.7); j < n * 0.93; j += Math.max(4, every)) {
    ctx.strokeStyle = css(band, 0.8)
    const t = Math.min(n, j + Math.round(every * 0.24))
    ctx.lineWidth = girth(j / n) * 1.5
    ctx.beginPath()
    for (let q = j; q <= t; q++) ctx.lineTo(...pts[q])
    ctx.stroke()
  }
  ctx.restore()
  cut((c) => {
    c.translate(hx, hy)
    c.rotate(turn)
    c.beginPath()
    c.ellipse(s * 0.05, 0, s * 0.25, s * 0.2, 0, 0, 7)
    c.fill()
  }, mix(base, pal.lightMix, 0.06))
  ctx.save()
  ctx.translate(hx, hy)
  ctx.rotate(turn)
  for (const y of [-0.09, 0.09]) {
    ctx.fillStyle = css(pal.felt)
    ctx.beginPath(), ctx.arc(s * 0.1, y * s, s * 0.056, 0, 7), ctx.fill()
    ctx.fillStyle = css(pal.ink)
    ctx.beginPath(), ctx.arc(s * 0.115, y * s, s * 0.03, 0, 7), ctx.fill()
  }
  ctx.restore()
}
