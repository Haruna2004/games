// Chess men as embroidered patches: a satin-stitched silhouette with a stem-stitched edge.
import { satin, outline, type Pt } from '@kit/render/cloth'
import { PALETTE, type Palette, type Theme } from '@kit/render/palette'
import { css, drawStitches, mix, rng, shadow, type Ctx } from '@kit/render/thread'

const ball = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`
const FOOT = 'M22 91Q22 81 31 80L69 80Q78 81 78 91Z'
/** Drawn on a 100 x 100 square; parts overlap into one shape. `marks` are stitched on top. */
const SHAPES: Record<number, { parts: string[]; marks: string[] }> = {
  1: { parts: [ball(50, 33, 15), 'M35 48Q50 42 65 48L65 54L58 56C59 66 63 73 68 81L32 81C37 73 41 66 42 56L35 54Z', FOOT], marks: ['M37 75L63 75'] },
  2: { parts: ['M32 81C31 64 47 60 48 47C42 52 37 51 33 56C28 62 19 58 20 50C21 44 31 37 33 29C34 25 36 23 37 22L36 11L47 18C68 19 79 38 76 62C75 70 73 76 73 81Z', FOOT], marks: ['M54 25C65 32 69 46 66 62', 'M38 32L41 32', 'M36 75L68 75'] },
  3: { parts: [ball(50, 15, 5.5), 'M50 18C66 29 71 42 65 52C63 56 58 58 58 58C59 68 63 74 68 81L32 81C37 74 41 68 42 58C42 58 37 56 35 52C29 42 34 29 50 18Z', FOOT], marks: ['M50 31L50 45', 'M43 38L57 38', 'M37 75L63 75'] },
  4: { parts: ['M26 18L38 18L38 27L44 27L44 18L56 18L56 27L62 27L62 18L74 18L74 38L65 45L67 72L71 81L29 81L33 72L35 45L26 38Z', FOOT], marks: ['M35 45L65 45', 'M36 73L64 73'] },
  5: { parts: ['M17 30L35 53L34 23L45 50L50 18L55 50L66 23L65 53L83 30L71 67L72 81L28 81L29 67Z', ball(17, 28, 5), ball(34, 20, 5), ball(50, 15, 5), ball(66, 20, 5), ball(83, 28, 5), FOOT], marks: ['M32 66Q50 60 68 66', 'M33 75L67 75'] },
  6: { parts: ['M45.5 6L54.5 6L54.5 12L61 12L61 20L54.5 20L54.5 32L45.5 32L45.5 20L39 20L39 12L45.5 12Z', 'M50 35C58 24 84 27 80 47C78 57 69 61 69 67L71 81L29 81L31 67C31 61 22 57 20 47C16 27 42 24 50 35Z', FOOT], marks: ['M50 38L50 62', 'M33 66Q50 60 67 66', 'M33 75L67 75'] },
}

const svgPath = (d: string) => {
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  p.setAttribute('d', d)
  return p
}
function points(d: string, gap: number): Pt[] {
  const p = svgPath(d)
  const len = p.getTotalLength()
  const n = Math.max(2, Math.round(len / gap))
  return Array.from({ length: n + 1 }, (_, i) => {
    const q = p.getPointAtLength((i / n) * len)
    return [q.x, q.y] as const
  })
}

/** `piece` as the engine has it: positive for the light side. Fills a size x size device-px square. */
export function drawMan(ctx: Ctx, piece: number, size: number, pal: Palette) {
  const light = piece > 0
  const { parts, marks } = SHAPES[Math.abs(piece)]
  const color = light ? pal.felt : pal.ink
  const edge = light ? mix(pal.felt, pal.shadeMix, 0.62) : mix(pal.ink, pal.lightMix, 0.2)
  const k = size / 100
  const whole = new Path2D()
  for (const d of parts) whole.addPath(new Path2D(d), new DOMMatrix([k, 0, 0, k, 0, 0]))
  const thread = Math.max(1.3, size * 0.026)

  // the edge first, so only its outer half shows round the joined-up shape
  ctx.save()
  ctx.lineJoin = 'round'
  shadow(ctx, css(pal.shadowInk, 0.5), size * 0.045, size * 0.012, size * 0.03)
  ctx.strokeStyle = css(edge)
  ctx.lineWidth = size * 0.06
  ctx.stroke(whole)
  ctx.restore()
  for (const d of parts) {
    const pts = points(d, 5.5).map(([x, y]) => [x * k, y * k] as const)
    drawStitches(ctx, outline(pts, size * 0.036), { color: edge, width: size * 0.036, pal, rand: rng(3), tone: 0.08, holes: false, shadow: 0, light: 0.8 })
  }
  satin(ctx, size, size, (c) => c.fill(whole), color, thread, pal, 7 + piece)
  // a soft dome, so it looks padded
  ctx.save()
  ctx.clip(whole)
  const g = ctx.createRadialGradient(size * 0.36, size * 0.3, size * 0.05, size * 0.5, size * 0.55, size * 0.6)
  g.addColorStop(0, css(pal.lightMix, light ? 0.3 : 0.16))
  g.addColorStop(1, css(pal.shadeMix, light ? 0.2 : 0.3))
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  ctx.restore()
  for (const d of marks) {
    const pts = points(d, 6)
    drawStitches(ctx, pts.slice(1).map((p, i) => [pts[i][0] * k, pts[i][1] * k, p[0] * k, p[1] * k] as const), { color: light ? pal.card : pal.seats[1], width: size * 0.034, pal, rand: rng(5), tone: 0.06, holes: false, shadow: 0.7 })
  }
}

const cache = new Map<string, string>()
export function manSprite(piece: number, theme: Theme, css: number, dpr = Math.min(3, window.devicePixelRatio || 1)): string {
  const px = Math.max(16, Math.round(css * dpr))
  const key = `${piece}|${theme}|${px}`
  let url = cache.get(key)
  if (!url) {
    const c = Object.assign(document.createElement('canvas'), { width: px, height: px })
    drawMan(c.getContext('2d')!, piece, px, PALETTE[theme])
    url = c.toDataURL()
    cache.set(key, url)
    if (cache.size > 80) cache.delete(cache.keys().next().value!)
  }
  return url
}
