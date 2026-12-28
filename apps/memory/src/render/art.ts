// Twelve little embroideries, and the backs that hide them. Drawn in a 100 by 100 box.
import { cotton, satin } from '@kit/render/cloth'
import type { Palette, RGB } from '@kit/render/palette'
import { spriteMaker } from '@kit/render/sprite'
import { drawStitches, mix, rng, type Ctx, type Stitch } from '@kit/render/thread'

export const NAMES = ['heart', 'star', 'moon', 'flower', 'leaf', 'fish', 'mushroom', 'cherries', 'house', 'butterfly', 'spool', 'umbrella']

const RED: RGB = [201, 65, 59]
const GOLD: RGB = [226, 166, 47]
const GREEN: RGB = [84, 138, 92]
const BLUE: RGB = [74, 108, 150]
const PINK: RGB = [214, 116, 142]
const PURPLE: RGB = [128, 88, 148]
const TEAL: RGB = [46, 134, 138]
const CREAM: RGB = [243, 228, 200]
const BROWN: RGB = [122, 82, 52]
const ORANGE: RGB = [222, 124, 52]

type Part = [RGB, string] | [RGB, string, number] // colour, svg path, stroke width if it's a line
const ring = (cx: number, cy: number, r: number) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0Z`
const round = (n: number, d: number, r: number) => Array.from({ length: n }, (_, i) => ring(50 + Math.cos((i / n) * 6.2832 - 1.5708) * d, 50 + Math.sin((i / n) * 6.2832 - 1.5708) * d, r)).join('')
const star = Array.from({ length: 10 }, (_, i) => {
  const r = i % 2 ? 15.5 : 35
  const a = (i / 10) * 6.2832 - 1.5708
  return `${i ? 'L' : 'M'}${50 + Math.cos(a) * r} ${53 + Math.sin(a) * r}`
}).join('') + 'Z'

const MOTIFS: Part[][] = [
  [[RED, 'M50 82C20 60 14 46 18 34C23 20 42 19 50 34C58 19 77 20 82 34C86 46 80 60 50 82Z']],
  [[GOLD, star]],
  [[BLUE, 'M62 17A34 34 0 1 0 83 62A28 28 0 1 1 62 17Z'], [GOLD, ring(72, 34, 5)]],
  [[PINK, round(6, 21, 13.5)], [GOLD, ring(50, 50, 11.5)]],
  [[GREEN, 'M20 80C14 40 40 18 82 18C84 60 60 86 20 80Z'], [[52, 96, 62], 'M22 78L66 34M38 62V44M50 50V36M44 57H62M56 45H70', 3.6]],
  [[ORANGE, 'M14 50C26 26 54 24 68 48L86 32V68L68 52C54 76 26 74 14 50Z'], [CREAM, ring(32, 45, 5)], [CREAM, 'M46 36Q54 50 46 64', 4]],
  [[CREAM, 'M40 50H60L63 82Q50 88 37 82Z'], [RED, 'M14 54C16 28 34 17 50 17S84 28 86 54Q50 62 14 54Z'], [CREAM, ring(36, 37, 5.5) + ring(57, 31, 4.5) + ring(69, 44, 5)]],
  [[GREEN, 'M34 62Q38 32 60 18Q64 40 67 58', 4.6], [GREEN, 'M60 18Q78 12 88 26Q72 34 60 18Z'], [[178, 40, 58], ring(32, 68, 16) + ring(67, 68, 16)], [CREAM, ring(27, 63, 3) + ring(62, 63, 3)]],
  [[CREAM, 'M24 46H76V82H24Z'], [TEAL, 'M12 50L50 16L88 50L80 54L50 28L20 54Z'], [BROWN, 'M43 82V60H57V82Z'], [GOLD, 'M30 54H39V63H30ZM61 54H70V63H61Z']],
  [[PURPLE, 'M48 48C34 12 10 18 16 40C19 52 32 56 48 52ZM52 48C66 12 90 18 84 40C81 52 68 56 52 52Z'], [PINK, 'M48 54C28 54 20 66 28 77C36 86 47 76 48 58ZM52 54C72 54 80 66 72 77C64 86 53 76 52 58Z'], [BROWN, 'M50 32V76', 6]],
  [[BROWN, 'M24 16H76V28H24ZM24 72H76V84H24Z'], [TEAL, 'M30 30H70V70H30Z'], [mix(TEAL, [255, 255, 255], 0.45), 'M31 38L69 34M31 47L69 43M31 56L69 52M31 65L69 61', 2.6], [TEAL, 'M69 63Q84 62 86 78', 3]],
  [[BROWN, 'M50 22V74Q50 84 41 84Q33 84 33 76', 4.6], [RED, 'M12 54C14 30 32 18 50 18S86 30 88 54Q80 46 70 54Q60 46 50 54Q40 46 30 54Q20 46 12 54Z'], [GOLD, 'M50 20Q36 34 38 50M50 20Q64 34 62 50', 2.6]],
]

/** One motif, filled with satin stitch, `s` across. */
export function drawMotif(ctx: Ctx, i: number, s: number, pal: Palette) {
  MOTIFS[i].forEach(([color, d, line], k) => {
    const p = new Path2D()
    p.addPath(new Path2D(d), new DOMMatrix([s / 100, 0, 0, s / 100, 0, 0]))
    satin(ctx, s, s, (c) => {
      if (!line) return c.fill(p)
      c.lineWidth = (line * s) / 100
      c.lineCap = c.lineJoin = 'round'
      c.stroke(p)
    }, color, s * 0.032, pal, i * 7 + k)
  })
}

const edge = (s: number, d: number, n: number): Stitch[] =>
  Array.from({ length: n }, (_, k) => {
    const [a, b] = [d + ((s - 2 * d) * (k + 0.16)) / n, d + ((s - 2 * d) * (k + 0.78)) / n]
    return [[a, d, b, d], [a, s - d, b, s - d], [d, a, d, b], [s - d, a, s - d, b]] as Stitch[]
  }).flat()

export function drawFace(ctx: Ctx, i: number, s: number, pal: Palette) {
  cotton(ctx, s, s, pal.felt, pal, 0.05, s * 0.13)
  drawStitches(ctx, edge(s, s * 0.075, 8), { color: mix(pal.ring, pal.felt, 0.25), width: s * 0.016, pal, rand: rng(5), shadow: 0.4, twist: false, holes: false })
  drawMotifIn(ctx, i, s, pal, 0.13)
}
function drawMotifIn(ctx: Ctx, i: number, s: number, pal: Palette, pad: number) {
  ctx.save()
  ctx.translate(s * pad, s * pad)
  drawMotif(ctx, i, Math.round(s * (1 - pad * 2)), pal)
  ctx.restore()
}

/** Every back is the same: a quilted diamond on burgundy cotton. */
export function drawBack(ctx: Ctx, s: number, pal: Palette) {
  cotton(ctx, s, s, pal.card, pal, 0.08, s * 0.13)
  const thread = mix(pal.felt, pal.card, 0.12)
  const o = { color: thread, pal, rand: rng(8), twist: false, shadow: 0.7 }
  drawStitches(ctx, edge(s, s * 0.085, 7), { ...o, width: s * 0.022 })
  const quilt: Stitch[] = []
  for (const r of [0.31, 0.17])
    for (let q = 0; q < 4; q++) {
      const p = (k: number) => [s / 2 + Math.cos((k * Math.PI) / 2) * r * s, s / 2 + Math.sin((k * Math.PI) / 2) * r * s]
      const [[ax, ay], [bx, by]] = [p(q), p(q + 1)]
      const n = r > 0.2 ? 5 : 3
      for (let k = 0; k < n; k++) {
        const [t, u] = [(k + 0.16) / n, (k + 0.82) / n]
        quilt.push([ax + (bx - ax) * t, ay + (by - ay) * t, ax + (bx - ax) * u, ay + (by - ay) * u])
      }
    }
  drawStitches(ctx, quilt, { ...o, width: s * 0.028 })
}

export const cardSprite = spriteMaker<number>((ctx, what, s, pal) => (what < 0 ? drawBack(ctx, s, pal) : drawFace(ctx, what, s, pal)))
