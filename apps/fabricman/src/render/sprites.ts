// Every actor and item, drawn once as embroidery into offscreen canvases.
// Sizes are in device pixels and depend only on the tile size.
import type { BonusKind } from '../game/levels'
import type { Dir } from '../game/maze'
import { C, type RGB } from './palette'
import { arcPts, backLine, castShadow, dark, ink, knot, lite, mix, noShadow, rgba, rng, satin, sprite, stemLine, stitches, type Ctx, type Pt, type Seg } from './stitch'

export const HERO_BOX = 1.8 // tiles
export const MOTH_BOX = 2.4
export const BUTTON_BOX = 1.35
export const BONUS_BOX = 1.9

export const MOUTHS = [0.04, 0.32, 0.6, 0.86] // half-angle, radians
const FACE = [-Math.PI / 2, Math.PI, Math.PI / 2, 0] // by Dir: up, left, down, right

export interface Sprites {
  ts: number
  hero: HTMLCanvasElement[][] // [dir][mouth]
  rival: HTMLCanvasElement[][] // versus: second player, same frames in its own thread
  moth: HTMLCanvasElement[][] // [moth id 0-3, 4 fright, 5 flash][wing frame]
  eyes: HTMLCanvasElement[] // [dir]
  frightFace: HTMLCanvasElement
  button: HTMLCanvasElement
  bonus: Record<BonusKind, HTMLCanvasElement>
}

export function makeSprites(ts: number): Sprites {
  const discs = (col: RGB) =>
    ([0, 1, 2, 3] as Dir[]).map((d) => MOUTHS.map((m) => sprite(ts * HERO_BOX, ts * HERO_BOX, (c) => drawHero(c, ts, d, m, ts * HERO_BOX, col))))
  const hero = discs(C.hero)
  const rival = discs(C.rival)
  const colors: RGB[] = [...C.moths, C.fright, C.flash]
  const moth = colors.map((col, i) =>
    [1, 0.8, 0.6].map((flap) => sprite(ts * MOTH_BOX, ts * MOTH_BOX, (c) => drawMoth(c, ts, col, flap, i >= 4, i))),
  )
  const eyes = ([0, 1, 2, 3] as Dir[]).map((d) => sprite(ts * MOTH_BOX, ts * MOTH_BOX, (c) => drawEyes(c, ts, d)))
  const frightFace = sprite(ts * MOTH_BOX, ts * MOTH_BOX, (c) => drawFrightFace(c, ts))
  const button = sprite(ts * BUTTON_BOX, ts * BUTTON_BOX, (c) => drawButton(c, ts))
  const kinds: BonusKind[] = ['spool', 'thimble', 'pincushion', 'scissors', 'tape', 'goldthimble']
  const bonus = Object.fromEntries(
    kinds.map((k) => [k, sprite(ts * BONUS_BOX, ts * BONUS_BOX, (c) => drawBonus(c, ts, k))]),
  ) as Record<BonusKind, HTMLCanvasElement>
  return { ts, hero, rival, moth, eyes, frightFace, button, bonus }
}

// ---------- hero: a padded satin disc that chomps ----------

export function heroPath(ctx: Ctx, cx: number, cy: number, R: number, face: number, mouth: number) {
  if (mouth < 0.06) {
    ctx.arc(cx, cy, R, 0, Math.PI * 2)
    return
  }
  const hx = cx - Math.cos(face) * R * 0.12
  const hy = cy - Math.sin(face) * R * 0.12
  ctx.moveTo(hx, hy)
  ctx.arc(cx, cy, R, face + mouth, face - mouth + Math.PI * 2)
  ctx.closePath()
}

export function drawHero(ctx: Ctx, ts: number, d: Dir, mouth: number, size = ts * HERO_BOX, col: RGB = C.hero) {
  const cx = size / 2
  const cy = size / 2
  const R = ts * 0.7
  const face = FACE[d]
  const rand = rng(31 + d)

  ctx.save()
  castShadow(ctx, ink(0.42), R * 0.18, R * 0.06, R * 0.11)
  ctx.beginPath()
  heroPath(ctx, cx, cy, R, face, mouth)
  ctx.fillStyle = rgba(dark(col, 0.3))
  ctx.fill()
  ctx.restore()

  satin(ctx, (c) => heroPath(c, cx, cy, R * 0.97, face, mouth), [cx - R, cy - R, R * 2, R * 2], {
    color: col, w: Math.max(1.2, R * 0.15), angle: -0.56, rand,
  })

  // stem stitch outline round the rim and into the mouth
  const pts: Pt[] = mouth < 0.06
    ? arcPts(cx, cy, R * 0.93, R * 0.93, 0, Math.PI * 2, 40)
    : [
        [cx - Math.cos(face) * R * 0.1, cy - Math.sin(face) * R * 0.1],
        ...arcPts(cx, cy, R * 0.93, R * 0.93, face + mouth, face - mouth + Math.PI * 2, 36),
        [cx - Math.cos(face) * R * 0.1, cy - Math.sin(face) * R * 0.1],
      ]
  stitches(ctx, stemLine(pts, R * 0.12), { color: dark(col, 0.36), w: Math.max(1, R * 0.11), rand, tone: 0.05, shadow: 0.7 })

  // eye: a dark knot above the mouth
  const side = d === 1 || d === 2 ? 1 : -1
  const ea = face + side * 1.05
  knot(ctx, cx + Math.cos(ea) * R * 0.48, cy + Math.sin(ea) * R * 0.48, R * 0.14, C.eye, rand)
}

// ---------- moths ----------

// Wing outlines as cubic bezier chains, right side, in moth units (x out, y down).
// Moths hold their forewings swept back like a delta; the hindwings peek out beneath.
type Bez = readonly [Pt, Pt, Pt, Pt]
const FORE: Bez[] = [
  [[0.08, -0.3], [0.4, -0.5], [0.82, -0.3], [0.98, 0.08]],
  [[0.98, 0.08], [1.0, 0.26], [0.8, 0.44], [0.6, 0.46]],
  [[0.6, 0.46], [0.38, 0.4], [0.2, 0.26], [0.1, 0.14]],
]
const HIND: Bez[] = [
  [[0.08, 0.0], [0.42, 0.02], [0.72, 0.2], [0.66, 0.42]],
  [[0.66, 0.42], [0.6, 0.62], [0.3, 0.66], [0.1, 0.42]],
]

function wing(bez: Bez[], cx: number, cy: number, u: number, s: number, flap: number) {
  // the root stays put; the rest folds in as the wing beats
  const P = ([x, y]: Pt): Pt => [cx + s * u * (x < 0.12 ? x : 0.12 + (x - 0.12) * flap), cy + u * y]
  const path = (c: Ctx) => {
    const a = P(bez[0][0])
    c.moveTo(a[0], a[1])
    for (const [, p1, p2, p3] of bez) {
      const [x1, y1] = P(p1)
      const [x2, y2] = P(p2)
      const [x3, y3] = P(p3)
      c.bezierCurveTo(x1, y1, x2, y2, x3, y3)
    }
    c.closePath()
  }
  const pts: Pt[] = []
  for (const [p0, p1, p2, p3] of bez) {
    for (let i = 0; i <= 10; i++) {
      const t = i / 10
      const m = 1 - t
      const k = [m * m * m, 3 * m * m * t, 3 * m * t * t, t * t * t]
      pts.push(P([
        k[0] * p0[0] + k[1] * p1[0] + k[2] * p2[0] + k[3] * p3[0],
        k[0] * p0[1] + k[1] * p1[1] + k[2] * p2[1] + k[3] * p3[1],
      ]))
    }
  }
  return { path, pts }
}

function drawMoth(ctx: Ctx, ts: number, col: RGB, flap: number, scared: boolean, seed: number) {
  const S = ts * MOTH_BOX
  const cx = S / 2
  const cy = S / 2 + ts * 0.08
  const u = ts * 1.0
  const rand = rng(57 + seed * 13 + Math.round(flap * 10))
  const w = Math.max(1.1, u * 0.09)
  const sides = [-1, 1].map((s) => ({
    s,
    fore: wing(FORE, cx, cy, u, s, flap),
    hind: wing(HIND, cx, cy, u, s, flap),
  }))

  // shadow of the whole moth on the cloth
  ctx.save()
  castShadow(ctx, ink(0.38), u * 0.14, u * 0.05, u * 0.1)
  ctx.fillStyle = rgba(dark(col, 0.3))
  ctx.beginPath()
  for (const sd of sides) {
    sd.fore.path(ctx)
    sd.hind.path(ctx)
  }
  ctx.fill()
  ctx.restore()

  const hindCol = mix(dark(col, 0.1), C.linen, 0.25)
  const box = [cx - u * 1.1, cy - u * 0.6, u * 2.2, u * 1.3] as const
  for (const { s, hind } of sides) {
    satin(ctx, hind.path, box, { color: hindCol, w, angle: s > 0 ? 1.1 : Math.PI - 1.1, rand, dome: 0.5 })
  }
  for (const { s, fore } of sides) {
    satin(ctx, fore.path, box, { color: col, w, angle: s > 0 ? 0.55 : Math.PI - 0.55, rand, dome: 0.7 })
  }

  // outlines in back stitch, then a zigzag band across each forewing
  const lines: Seg[] = []
  for (const { hind, fore } of sides) {
    lines.push(...backLine(hind.pts, u * 0.15))
    lines.push(...backLine(fore.pts, u * 0.15))
  }
  stitches(ctx, lines, { color: dark(col, 0.45), w: w * 0.6, rand, tone: 0.04, shadow: 0.5, twist: false })
  const band: Seg[] = []
  for (const s of [-1, 1]) {
    const zig: Pt[] = [[0.2, 0.0], [0.38, -0.08], [0.5, 0.08], [0.66, -0.02], [0.8, 0.14]]
    for (let i = 1; i < zig.length; i++) {
      const [ax, ay] = zig[i - 1]
      const [bx, by] = zig[i]
      const fx = (x: number) => cx + s * u * (0.12 + (x - 0.12) * flap)
      band.push([fx(ax), cy + u * ay, fx(bx), cy + u * by])
    }
  }
  stitches(ctx, band, { color: dark(col, 0.35), w: w * 0.55, rand, twist: false, shadow: 0.3 })

  if (!scared) {
    for (const s of [-1, 1]) knot(ctx, cx + s * u * (0.12 + 0.5 * flap), cy + u * 0.24, u * 0.07, lite(col, 0.55), rand)
  } else {
    // frayed: loose threads hanging off the wing edges
    ctx.save()
    ctx.lineCap = 'round'
    ctx.lineWidth = w * 0.42
    ctx.strokeStyle = rgba(dark(col, 0.25), 0.9)
    for (const { s, fore } of sides) {
      for (let i = 0; i < 4; i++) {
        const [x, y] = fore.pts[8 + Math.floor(rand() * 18)]
        ctx.beginPath()
        ctx.moveTo(x, y)
        ctx.quadraticCurveTo(x + s * u * 0.1, y + u * 0.06, x + s * u * (0.08 + rand() * 0.1), y + u * (0.1 + rand() * 0.14))
        ctx.stroke()
      }
    }
    ctx.restore()
  }

  // feathered antennae: a curved stalk with little barbs either side
  const antCol = dark(col, 0.5)
  const ant: Seg[] = []
  for (const s of [-1, 1]) {
    const stalk = arcPts(cx + s * u * 0.42, cy - u * 0.36, u * 0.36, u * 0.4, s > 0 ? Math.PI : 0, s > 0 ? Math.PI * 1.4 : -Math.PI * 0.4, 6)
    for (let i = 1; i < stalk.length; i++) ant.push([stalk[i - 1][0], stalk[i - 1][1], stalk[i][0], stalk[i][1]])
    for (let i = 2; i < stalk.length; i++) {
      const [x, y] = stalk[i]
      const b = u * 0.07 * (1 - i / (stalk.length + 1))
      ant.push([x, y, x - b, y - b * 0.4], [x, y, x + b, y - b * 0.4])
    }
  }
  stitches(ctx, ant, { color: antCol, w: w * 0.42, rand, twist: false, shadow: 0.5 })

  // fuzzy body: a padded satin core with short fur stitches round it
  const bodyCol = dark(col, 0.3)
  const body = (c: Ctx) => c.ellipse(cx, cy + u * 0.02, u * 0.17, u * 0.44, 0, 0, Math.PI * 2)
  const fur: Seg[] = []
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2 + rand() * 0.2
    const ex = cx + Math.cos(a) * u * 0.15
    const ey = cy + u * 0.02 + Math.sin(a) * u * 0.4
    fur.push([ex, ey, ex + Math.cos(a) * u * 0.08, ey + Math.sin(a) * u * 0.05])
  }
  stitches(ctx, fur, { color: dark(bodyCol, 0.1), w: w * 0.5, rand, twist: false, shadow: 0.6 })
  ctx.save()
  castShadow(ctx, ink(0.4), u * 0.08, u * 0.03, u * 0.05)
  ctx.beginPath()
  body(ctx)
  ctx.fillStyle = rgba(dark(bodyCol, 0.2))
  ctx.fill()
  ctx.restore()
  satin(ctx, body, [cx - u * 0.2, cy - u * 0.45, u * 0.4, u * 0.95], { color: bodyCol, w: w * 0.8, angle: 0.08, rand, dome: 1 })
  const bands: Seg[] = []
  for (let i = 0; i < 3; i++) {
    const y = cy + u * (0.12 + i * 0.1)
    bands.push([cx - u * 0.13, y, cx + u * 0.13, y + u * 0.015])
  }
  stitches(ctx, bands, { color: lite(bodyCol, 0.3), w: w * 0.4, rand, twist: false, shadow: 0.3 })
}

const EYE_Y = 0.08 - 0.3 // head sits near the top of the body (moth units below the sprite centre)

/** Two cream knots with pupils looking the way the moth flies. Also all that's left when eaten. */
function drawEyes(ctx: Ctx, ts: number, d: Dir) {
  const S = ts * MOTH_BOX
  const u = ts * 1.0
  const cx = S / 2
  const cy = S / 2 + ts * EYE_Y
  const rand = rng(77 + d)
  const lx = [0, -1, 0, 1][d]
  const ly = [-1, 0, 1, 0][d]
  for (const s of [-1, 1]) {
    const x = cx + s * u * 0.13
    knot(ctx, x, cy, u * 0.115, C.knot, rand)
    ctx.fillStyle = rgba(C.eye)
    ctx.beginPath()
    ctx.arc(x + lx * u * 0.05, cy + ly * u * 0.05, u * 0.055, 0, Math.PI * 2)
    ctx.fill()
  }
}

function drawFrightFace(ctx: Ctx, ts: number) {
  const S = ts * MOTH_BOX
  const u = ts * 1.0
  const cx = S / 2
  const cy = S / 2 + ts * EYE_Y
  const rand = rng(5)
  for (const s of [-1, 1]) knot(ctx, cx + s * u * 0.11, cy, u * 0.07, C.knot, rand)
  // wobbly worried mouth in running stitch
  const pts: Pt[] = []
  for (let i = 0; i <= 8; i++) pts.push([cx - u * 0.14 + (u * 0.28 * i) / 8, cy + u * 0.17 + (i % 2 ? -1 : 1) * u * 0.03])
  stitches(ctx, backLine(pts, u * 0.07, 0.15), { color: C.knot, w: u * 0.035, rand, twist: false, shadow: 0.5 })
}

// ---------- power pellet: a sewn-on pearl button ----------

function drawButton(ctx: Ctx, ts: number) {
  const S = ts * BUTTON_BOX
  const cx = S / 2
  const cy = S / 2
  const R = ts * 0.46
  ctx.save()
  castShadow(ctx, ink(0.5), R * 0.3, R * 0.1, R * 0.18)
  ctx.fillStyle = rgba(dark(C.pearl, 0.2))
  ctx.beginPath()
  ctx.arc(cx, cy, R, 0, Math.PI * 2)
  ctx.fill()
  noShadow(ctx)
  // nacre: soft shifting tints
  const g = ctx.createRadialGradient(cx - R * 0.35, cy - R * 0.4, R * 0.05, cx, cy, R)
  g.addColorStop(0, rgba(lite(C.pearl, 0.6)))
  g.addColorStop(0.45, rgba(C.pearl))
  g.addColorStop(0.8, rgba(mix(C.pearl, [196, 206, 222], 0.35)))
  g.addColorStop(1, rgba(dark(C.pearl, 0.22)))
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.arc(cx, cy, R * 0.96, 0, Math.PI * 2)
  ctx.fill()
  // dished centre
  ctx.strokeStyle = rgba(dark(C.pearl, 0.25), 0.7)
  ctx.lineWidth = R * 0.08
  ctx.beginPath()
  ctx.arc(cx, cy, R * 0.68, 0, Math.PI * 2)
  ctx.stroke()
  ctx.strokeStyle = rgba(lite(C.pearl, 0.8), 0.8)
  ctx.lineWidth = R * 0.05
  ctx.beginPath()
  ctx.arc(cx, cy, R * 0.74, Math.PI * 0.95, Math.PI * 1.6)
  ctx.stroke()
  // four holes
  const h = R * 0.26
  const holes: Pt[] = [[cx - h, cy - h], [cx + h, cy - h], [cx - h, cy + h], [cx + h, cy + h]]
  ctx.fillStyle = rgba(dark(C.pearl, 0.6))
  for (const [x, y] of holes) {
    ctx.beginPath()
    ctx.arc(x, y, R * 0.1, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()
  // the thread holding it on
  stitches(ctx, [
    [holes[0][0], holes[0][1], holes[3][0], holes[3][1]],
    [holes[1][0], holes[1][1], holes[2][0], holes[2][1]],
  ], { color: C.pearlThread, w: R * 0.16, rand: rng(9), twist: true, shadow: 0.7 })
}

// ---------- bonus items ----------

function drawBonus(ctx: Ctx, ts: number, k: BonusKind) {
  const S = ts * BONUS_BOX
  const cx = S / 2
  const cy = S / 2
  const u = ts * 0.72
  const rand = rng(k.length * 17)
  const w = Math.max(1.1, u * 0.14)
  switch (k) {
    case 'spool': {
      const top = (c: Ctx) => c.ellipse(cx, cy - u * 0.62, u * 0.62, u * 0.18, 0, 0, Math.PI * 2)
      const bot = (c: Ctx) => c.ellipse(cx, cy + u * 0.62, u * 0.62, u * 0.18, 0, 0, Math.PI * 2)
      const thread = (c: Ctx) => c.rect(cx - u * 0.45, cy - u * 0.6, u * 0.9, u * 1.2)
      shadowFill(ctx, (c) => { top(c); bot(c); thread(c) }, C.wood, u)
      satin(ctx, bot, [cx - u * 0.7, cy + u * 0.4, u * 1.4, u * 0.45], { color: C.wood, w, angle: 0.2, rand })
      satin(ctx, thread, [cx - u * 0.5, cy - u * 0.65, u, u * 1.3], { color: C.moths[2], w, angle: 0.08, rand })
      satin(ctx, top, [cx - u * 0.7, cy - u * 0.85, u * 1.4, u * 0.45], { color: C.woodLight, w, angle: 0.2, rand })
      knot(ctx, cx, cy - u * 0.62, u * 0.1, C.woodDark, rand)
      stitches(ctx, stemLine([[cx + u * 0.45, cy + u * 0.1], [cx + u * 0.75, cy + u * 0.2], [cx + u * 0.8, cy + u * 0.5]], w * 0.6), { color: C.moths[2], w: w * 0.55, rand, twist: false })
      break
    }
    case 'thimble':
    case 'goldthimble': {
      const metal: RGB = k === 'thimble' ? [176, 180, 186] : [222, 172, 64]
      const body = (c: Ctx) => {
        c.moveTo(cx - u * 0.6, cy + u * 0.62)
        c.lineTo(cx - u * 0.48, cy - u * 0.3)
        c.quadraticCurveTo(cx, cy - u * 0.95, cx + u * 0.48, cy - u * 0.3)
        c.lineTo(cx + u * 0.6, cy + u * 0.62)
        c.closePath()
      }
      shadowFill(ctx, body, metal, u)
      ctx.save()
      ctx.beginPath()
      body(ctx)
      ctx.clip()
      const g = ctx.createLinearGradient(cx - u * 0.6, 0, cx + u * 0.6, 0)
      g.addColorStop(0, rgba(dark(metal, 0.25)))
      g.addColorStop(0.3, rgba(lite(metal, 0.55)))
      g.addColorStop(0.6, rgba(metal))
      g.addColorStop(1, rgba(dark(metal, 0.35)))
      ctx.fillStyle = g
      ctx.fillRect(cx - u, cy - u, u * 2, u * 2)
      ctx.fillStyle = rgba(dark(metal, 0.45), 0.55)
      for (let row = 0; row < 5; row++) {
        for (let col = -3; col <= 3; col++) {
          const x = cx + col * u * 0.17 + (row % 2) * u * 0.085
          const y = cy - u * 0.45 + row * u * 0.17
          ctx.beginPath()
          ctx.arc(x, y, u * 0.04, 0, Math.PI * 2)
          ctx.fill()
        }
      }
      ctx.restore()
      // rolled rim
      ctx.fillStyle = rgba(lite(metal, 0.2))
      ctx.beginPath()
      ctx.ellipse(cx, cy + u * 0.6, u * 0.64, u * 0.13, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.strokeStyle = rgba(dark(metal, 0.4), 0.8)
      ctx.lineWidth = u * 0.05
      ctx.stroke()
      break
    }
    case 'pincushion': {
      const tomato: RGB = [196, 58, 52]
      const ball = (c: Ctx) => c.ellipse(cx, cy + u * 0.1, u * 0.78, u * 0.62, 0, 0, Math.PI * 2)
      // pins behind the cushion
      for (const [a, col] of [[-0.6, C.moths[0]], [0.35, C.moths[3]], [-0.1, C.pearl]] as [number, RGB][]) {
        const x0 = cx + Math.sin(a) * u * 0.3
        const y0 = cy - u * 0.1
        const x1 = cx + Math.sin(a) * u * 1.0
        const y1 = cy - u * 0.95
        ctx.strokeStyle = rgba([150, 152, 158])
        ctx.lineWidth = u * 0.05
        ctx.beginPath()
        ctx.moveTo(x0, y0)
        ctx.lineTo(x1, y1)
        ctx.stroke()
        knot(ctx, x1, y1, u * 0.11, col, rand)
      }
      shadowFill(ctx, ball, tomato, u)
      satin(ctx, ball, [cx - u * 0.8, cy - u * 0.55, u * 1.6, u * 1.3], { color: tomato, w, angle: 1.35, rand })
      const ribs: Seg[] = []
      for (const k2 of [-0.45, 0, 0.45]) {
        const pts = arcPts(cx + k2 * u * 0.6, cy + u * 0.1, Math.abs(k2) * u * 0.5 + u * 0.05, u * 0.6, -Math.PI / 2, Math.PI / 2, 8)
        ribs.push(...backLine(k2 < 0 ? pts.map(([x, y]) => [cx * 2 - x, y] as Pt) : pts, u * 0.16))
      }
      stitches(ctx, ribs, { color: dark(tomato, 0.4), w: w * 0.5, rand, twist: false })
      const leaf = (c: Ctx) => {
        for (let i = 0; i < 5; i++) {
          const a = -Math.PI / 2 + (i - 2) * 0.62
          c.moveTo(cx, cy - u * 0.5)
          c.quadraticCurveTo(cx + Math.cos(a - 0.3) * u * 0.4, cy - u * 0.5 + Math.sin(a - 0.3) * u * 0.25, cx + Math.cos(a) * u * 0.4, cy - u * 0.5 + Math.sin(a) * u * 0.28)
          c.quadraticCurveTo(cx + Math.cos(a + 0.3) * u * 0.4, cy - u * 0.5 + Math.sin(a + 0.3) * u * 0.25, cx, cy - u * 0.5)
        }
      }
      satin(ctx, leaf, [cx - u * 0.5, cy - u * 0.85, u, u * 0.7], { color: [92, 132, 84], w: w * 0.8, angle: 1.2, rand, dome: 0.4 })
      break
    }
    case 'scissors': {
      const steel: RGB = [178, 182, 190]
      const handle: RGB = [201, 65, 59]
      ctx.save()
      ctx.translate(cx, cy)
      ctx.rotate(-0.78)
      for (const s of [-1, 1]) {
        const blade = (c: Ctx) => {
          c.moveTo(0, s * u * 0.08)
          c.lineTo(u * 1.05, s * u * 0.02)
          c.lineTo(u * 0.1, s * u * 0.2)
          c.closePath()
        }
        shadowFill(ctx, blade, steel, u * 0.6)
        ctx.fillStyle = rgba(s > 0 ? dark(steel, 0.1) : lite(steel, 0.3))
        ctx.beginPath()
        blade(ctx)
        ctx.fill()
      }
      for (const s of [-1, 1]) {
        ctx.save()
        castShadow(ctx, ink(0.4), u * 0.1, u * 0.04, u * 0.07)
        ctx.strokeStyle = rgba(handle)
        ctx.lineWidth = u * 0.17
        ctx.beginPath()
        ctx.ellipse(-u * 0.5, s * u * 0.3, u * 0.28, u * 0.2, s * 0.4, 0, Math.PI * 2)
        ctx.moveTo(-u * 0.25, s * u * 0.18)
        ctx.lineTo(0, s * u * 0.06)
        ctx.stroke()
        ctx.restore()
        ctx.strokeStyle = rgba(lite(handle, 0.4), 0.7)
        ctx.lineWidth = u * 0.05
        ctx.beginPath()
        ctx.ellipse(-u * 0.5, s * u * 0.3, u * 0.27, u * 0.19, s * 0.4, Math.PI, Math.PI * 1.6)
        ctx.stroke()
      }
      knot(ctx, 0, 0, u * 0.08, [120, 124, 130], rand)
      ctx.restore()
      break
    }
    case 'tape': {
      const shell: RGB = C.moths[3]
      const tape: RGB = [236, 214, 140]
      const strip = (c: Ctx) => c.rect(cx - u * 0.1, cy + u * 0.25, u * 0.9, u * 0.3)
      shadowFill(ctx, strip, tape, u * 0.5)
      ctx.fillStyle = rgba(tape)
      ctx.beginPath()
      strip(ctx)
      ctx.fill()
      ctx.strokeStyle = rgba(C.eye, 0.7)
      ctx.lineWidth = u * 0.03
      ctx.beginPath()
      for (let i = 0; i < 8; i++) {
        const x = cx + u * 0.05 + i * u * 0.1
        ctx.moveTo(x, cy + u * 0.25)
        ctx.lineTo(x, cy + u * (i % 2 ? 0.33 : 0.38))
      }
      ctx.stroke()
      const caseP = (c: Ctx) => c.arc(cx - u * 0.12, cy - u * 0.05, u * 0.62, 0, Math.PI * 2)
      shadowFill(ctx, caseP, shell, u)
      satin(ctx, caseP, [cx - u * 0.75, cy - u * 0.7, u * 1.3, u * 1.3], { color: shell, w, angle: -0.5, rand })
      stitches(ctx, stemLine(arcPts(cx - u * 0.12, cy - u * 0.05, u * 0.42, u * 0.42, 0, Math.PI * 2, 24), w * 0.6), { color: dark(shell, 0.35), w: w * 0.5, rand, twist: false })
      knot(ctx, cx - u * 0.12, cy - u * 0.05, u * 0.14, C.pearl, rand)
      break
    }
  }
}

function shadowFill(ctx: Ctx, shape: (c: Ctx) => void, col: RGB, u: number) {
  ctx.save()
  castShadow(ctx, ink(0.42), u * 0.16, u * 0.05, u * 0.1)
  ctx.fillStyle = rgba(dark(col, 0.25))
  ctx.beginPath()
  shape(ctx)
  ctx.fill()
  ctx.restore()
}
