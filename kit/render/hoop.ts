// The wooden embroidery hoop with its brass screw, shared by every board that sits in one.
import type { Palette } from './palette'
import { css, mix, rng, shadow, type Ctx, type RGB, type ThreadPalette } from './thread'

export interface Box {
  x: number
  y: number
  w: number
  h: number
  r: number
}

export interface Frame {
  cell: number // scale: grain, shadows and screw follow it
  hoop: Box
  inner: Box // the cloth inside
  wood: number // ring thickness
}

export interface HoopPalette extends ThreadPalette {
  rimShadow: string
  wood: RGB
  woodLight: RGB
  woodDark: RGB
  grain: RGB
  brass: RGB
  brassLight: RGB
  brassDark: RGB
}

export function rrect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  r = Math.max(0, Math.min(r, w / 2, h / 2))
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}
export const inset = (b: Box, d: number) => ({ x: b.x + d, y: b.y + d, w: b.w - 2 * d, h: b.h - 2 * d, r: Math.max(0, b.r - d) })
export const rr = (ctx: Ctx, b: Box) => rrect(ctx, b.x, b.y, b.w, b.h, b.r)

/** Shadow the frame casts onto the cloth inside. */
export function drawRimShadow(ctx: Ctx, l: Frame, pal: HoopPalette) {
  const { hoop, inner, cell: c } = l
  ctx.save()
  ctx.beginPath()
  rr(ctx, inner)
  ctx.clip()
  ctx.beginPath()
  ctx.rect(hoop.x - c * 2, hoop.y - c * 2, hoop.w + c * 4, hoop.h + c * 4)
  rr(ctx, inner)
  shadow(ctx, pal.rimShadow, c * 0.32, c * 0.06, c * 0.09)
  ctx.fillStyle = '#000'
  ctx.fill('evenodd')
  ctx.restore()
}

export function drawFrame(ctx: Ctx, l: Frame, pal: HoopPalette, rand: () => number = rng(7)) {
  if (pal.stuff) return pal.stuff.frame(ctx, l, pal as Palette)
  drawHoop(ctx, l, pal, rand)
  drawScrew(ctx, l, pal)
}

function drawHoop(ctx: Ctx, l: Frame, pal: HoopPalette, rand: () => number) {
  const { hoop, wood } = l
  const c = l.cell
  const ring = () => {
    ctx.beginPath()
    rr(ctx, hoop)
    rr(ctx, inset(hoop, wood))
  }

  // drop shadow on the fabric (outside + inside)
  ctx.save()
  ring()
  shadow(ctx, css(pal.shadowInk, pal.shadowAlpha * 1.25), c * 0.28, c * 0.07, c * 0.12)
  ctx.fillStyle = css(pal.woodDark)
  ctx.fill('evenodd')
  ctx.restore()

  ctx.save()
  ring()
  ctx.clip('evenodd')

  // two nested rings: outer band (higher), inner band (lower, darker)
  const split = 0.6
  const lx = -0.45 / 0.71
  const ly = -0.55 / 0.71
  const step = 0.5
  const n = Math.ceil(wood / step)
  for (let i = 0; i <= n; i++) {
    const t = i / n
    const band = t < split ? t / split : (t - split) / (1 - split)
    const low = t >= split
    // cylinder cross-section: a=-90..90deg across the band
    const a = (band - 0.5) * Math.PI
    const outward = -Math.sin(a) // + = facing outward from hoop centre
    const up = Math.cos(a)
    const amb = low ? 0.62 : 0.7
    const lit = (o: number) => amb + 0.36 * up * 0.75 + 0.42 * o * outward
    const b = inset(hoop, t * wood)
    const grad = ctx.createLinearGradient(b.x, b.y, b.x + b.w, b.y + b.h)
    const k1 = lit(Math.hypot(lx, ly) * 0.9)
    const k2 = lit(0)
    const k3 = lit(-0.9)
    const shade = (k: number) =>
      css(k > 1 ? mix(pal.wood, pal.woodLight, Math.min(1, (k - 1) * 2.4)) : mix(pal.wood, pal.woodDark, Math.min(1, (1 - k) * 1.6)))
    grad.addColorStop(0, shade(k1))
    grad.addColorStop(0.5, shade(k2))
    grad.addColorStop(1, shade(k3))
    ctx.strokeStyle = grad
    ctx.lineWidth = step * 2.2
    ctx.beginPath()
    rr(ctx, b)
    ctx.stroke()
  }

  // grain: long broken streaks following the bend
  for (let i = 0; i < Math.round(wood * 3); i++) {
    const t = rand()
    const b = inset(hoop, t * wood)
    const dash: number[] = []
    for (let d = 0; d < 14; d++) dash.push(c * (0.3 + rand() * 2.4), c * (0.1 + rand() * 1.4))
    ctx.setLineDash(dash)
    ctx.lineDashOffset = rand() * 100
    const dark = rand() < 0.75
    ctx.strokeStyle = dark ? css(pal.grain, 0.1 + rand() * 0.22) : css(pal.woodLight, 0.12 + rand() * 0.2)
    ctx.lineWidth = 0.4 + rand() * Math.max(0.6, c * 0.025)
    ctx.beginPath()
    rr(ctx, b)
    ctx.stroke()
  }
  ctx.setLineDash([])

  // groove between the two rings + specular highlights
  const groove = inset(hoop, split * wood)
  ctx.lineWidth = Math.max(1, c * 0.03)
  ctx.strokeStyle = css(pal.woodDark, 0.85)
  ctx.beginPath()
  rr(ctx, groove)
  ctx.stroke()
  ctx.lineWidth = Math.max(0.6, c * 0.012)
  ctx.strokeStyle = css(pal.woodLight, 0.45)
  ctx.beginPath()
  rr(ctx, inset(hoop, split * wood + c * 0.025))
  ctx.stroke()

  const spec = (d: number, alpha: number, lw: number) => {
    const b = inset(hoop, d)
    const sg = ctx.createLinearGradient(b.x, b.y, b.x + b.w * 0.8, b.y + b.h * 0.8)
    sg.addColorStop(0, css(pal.lightMix, alpha))
    sg.addColorStop(0.45, css(pal.lightMix, alpha * 0.25))
    sg.addColorStop(0.7, css(pal.lightMix, 0))
    ctx.strokeStyle = sg
    ctx.lineWidth = lw
    ctx.beginPath()
    rr(ctx, b)
    ctx.stroke()
  }
  spec(wood * split * 0.32, 0.5, Math.max(1, c * 0.04))
  spec(wood * (split + (1 - split) * 0.4), 0.22, Math.max(0.8, c * 0.025))

  // crisp outer + inner edges
  ctx.lineWidth = Math.max(1, c * 0.02)
  ctx.strokeStyle = css(pal.woodDark, 0.9)
  ctx.beginPath()
  rr(ctx, inset(hoop, 0.5))
  ctx.stroke()
  ctx.beginPath()
  rr(ctx, inset(hoop, wood - 0.5))
  ctx.stroke()
  ctx.restore()
}

function drawScrew(ctx: Ctx, l: Frame, pal: HoopPalette) {
  const c = l.cell * 1.25
  const cx = l.hoop.x + l.hoop.w / 2
  const top = l.hoop.y
  const tabW = c * 0.3
  const tabH = c * 0.5
  const gap = c * 0.14
  const ty = top - c * 0.3
  const sy = top - c * 0.1 // screw axis

  const brassGrad = (x: number, y: number, w: number, h: number, vertical = true) => {
    const g = vertical ? ctx.createLinearGradient(x, y, x, y + h) : ctx.createLinearGradient(x, y, x + w, y)
    g.addColorStop(0, css(pal.brassLight))
    g.addColorStop(0.35, css(pal.brass))
    g.addColorStop(0.8, css(pal.brassDark))
    g.addColorStop(1, css(mix(pal.brassDark, pal.shadeMix, 0.3)))
    return g
  }
  const withShadow = (fn: () => void) => {
    ctx.save()
    shadow(ctx, css(pal.shadowInk, pal.shadowAlpha * 1.4), c * 0.12, c * 0.04, c * 0.07)
    fn()
    ctx.restore()
  }

  // wooden lugs where the outer ring splits
  for (const s of [-1, 1]) {
    const x = s < 0 ? cx - gap / 2 - tabW : cx + gap / 2
    withShadow(() => {
      ctx.beginPath()
      rrect(ctx, x, ty, tabW, tabH, c * 0.07)
      const g = ctx.createLinearGradient(x, ty, x + tabW, ty + tabH)
      g.addColorStop(0, css(mix(pal.wood, pal.woodLight, 0.55)))
      g.addColorStop(1, css(mix(pal.wood, pal.woodDark, 0.45)))
      ctx.fillStyle = g
      ctx.fill()
    })
    ctx.strokeStyle = css(pal.woodDark, 0.8)
    ctx.lineWidth = Math.max(0.8, c * 0.015)
    ctx.beginPath()
    rrect(ctx, x, ty, tabW, tabH, c * 0.07)
    ctx.stroke()
    // brass ferrule plate
    const px = x + tabW * 0.18
    const pw = tabW * 0.64
    ctx.beginPath()
    rrect(ctx, px, sy - c * 0.11, pw, c * 0.22, c * 0.04)
    ctx.fillStyle = brassGrad(px, sy - c * 0.11, pw, c * 0.22)
    ctx.fill()
  }

  // threaded shaft through both lugs
  const shL = cx - gap / 2 - tabW * 1.2
  const shR = cx + gap / 2 + tabW * 1.15
  const shH = c * 0.085
  ctx.beginPath()
  rrect(ctx, shL, sy - shH / 2, shR - shL, shH, shH / 2)
  ctx.fillStyle = brassGrad(shL, sy - shH / 2, shR - shL, shH)
  ctx.fill()
  ctx.strokeStyle = css(pal.brassDark, 0.7)
  ctx.lineWidth = Math.max(0.5, c * 0.01)
  ctx.beginPath()
  for (let x = cx - gap / 2 + c * 0.01; x < cx + gap / 2; x += c * 0.028) {
    ctx.moveTo(x, sy - shH / 2)
    ctx.lineTo(x + c * 0.015, sy + shH / 2)
  }
  ctx.stroke()

  // knurled thumb nut on the right + round head on the left
  const nx = shR - c * 0.02
  const nw = c * 0.2
  const nh = c * 0.36
  withShadow(() => {
    ctx.beginPath()
    rrect(ctx, nx, sy - nh / 2, nw, nh, c * 0.05)
    ctx.fillStyle = brassGrad(nx, sy - nh / 2, nw, nh)
    ctx.fill()
  })
  ctx.strokeStyle = css(pal.brassDark, 0.55)
  ctx.lineWidth = Math.max(0.5, c * 0.012)
  ctx.beginPath()
  for (let x = nx + c * 0.03; x < nx + nw - c * 0.02; x += c * 0.035) {
    ctx.moveTo(x, sy - nh / 2 + c * 0.03)
    ctx.lineTo(x, sy + nh / 2 - c * 0.03)
  }
  ctx.stroke()
  ctx.beginPath()
  rrect(ctx, nx, sy - nh / 2, nw, nh, c * 0.05)
  ctx.strokeStyle = css(mix(pal.brassDark, pal.shadeMix, 0.4), 0.8)
  ctx.stroke()

  const hx = shL + c * 0.02
  const hr = c * 0.1
  withShadow(() => {
    ctx.beginPath()
    ctx.arc(hx, sy, hr, 0, Math.PI * 2)
    const g = ctx.createRadialGradient(hx - hr * 0.4, sy - hr * 0.4, hr * 0.1, hx, sy, hr)
    g.addColorStop(0, css(pal.brassLight))
    g.addColorStop(0.6, css(pal.brass))
    g.addColorStop(1, css(pal.brassDark))
    ctx.fillStyle = g
    ctx.fill()
  })
  ctx.strokeStyle = css(pal.brassDark, 0.9)
  ctx.lineWidth = Math.max(0.8, c * 0.02)
  ctx.beginPath()
  ctx.moveTo(hx - hr * 0.55, sy)
  ctx.lineTo(hx + hr * 0.55, sy)
  ctx.stroke()
}
