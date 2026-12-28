// The Ayo board: twelve stitched pockets on linen, a long one at each end for what's been won.
import { cotton, makeCanvas } from '@kit/render/cloth'
import { drawFrame, drawRimShadow, rr, type Box, type Frame } from '@kit/render/hoop'
import { PALETTE, type Palette, type RGB, type Theme } from '@kit/render/palette'
import { css, drawStitches, mix, rng, shadow, type Ctx, type Stitch } from '@kit/render/thread'

export interface Layout extends Frame {
  width: number
  height: number
  pits: Box[] // 0-5 the near row, left to right; 6-11 the far row, right to left
  stores: [Box, Box] // near, far
  seed: number
}

export function layout(w: number, h: number): Layout {
  const width = Math.min(w, 600)
  const wood = Math.max(8, width * 0.028)
  const pad = width * 0.022
  const x0 = wood + pad + 2
  const col = (width - x0 * 2) / 6
  const gap = col * 0.16
  // as tall as there's room for, up to a deep pocket
  const store = Math.min(col * 0.9, h * 0.15)
  const label = 20
  const rest = h - (wood + pad) * 2 - 12 - store * 2 - label * 2 - gap * 5
  const pit = Math.max(col * 0.7, Math.min(col * 2.1, rest / 2))
  const height = (wood + pad) * 2 + 10 + store * 2 + label * 2 + gap * 5 + pit * 2
  if (height > h + 1 && width > 160) return layout(width * Math.max(0.6, Math.min(0.97, h / height)), h) // short and wide: narrower
  const hoop = { x: 2, y: 8, w: width - 4, h: height - 12, r: wood * 2.4 }
  const inner = { x: hoop.x + wood, y: hoop.y + wood, w: hoop.w - wood * 2, h: hoop.h - wood * 2, r: wood * 1.5 }
  const top = inner.y + pad
  const far = top + store + gap + label
  const near = far + pit + gap * 2
  const r = Math.min(col, pit) * 0.42
  const pits = Array.from({ length: 12 }, (_, i) => ({ x: x0 + (i < 6 ? i : 11 - i) * col + gap / 2, y: i < 6 ? near : far, w: col - gap, h: pit, r }))
  const long = (y: number) => ({ x: x0 + gap / 2, y, w: width - x0 * 2 - gap, h: store, r: store * 0.36 })
  return { width, height, wood, hoop, inner, cell: wood / 0.4, pits, stores: [long(near + pit + label + gap), long(top)], seed: col * 0.35 }
}

const CLOTH: Record<Theme, RGB> = { light: [126, 146, 160], dark: [82, 98, 112] }

/** A pocket: cloth sewn on round the sides and the bottom, open at the top. */
export function drawPocket(ctx: Ctx, b: Box, thread: RGB, cloth: RGB, pal: Palette, seed: number) {
  const shape = () => {
    ctx.beginPath()
    ctx.moveTo(b.x, b.y)
    ctx.lineTo(b.x + b.w, b.y)
    ctx.arcTo(b.x + b.w, b.y + b.h, b.x, b.y + b.h, b.r)
    ctx.arcTo(b.x, b.y + b.h, b.x, b.y, b.r)
    ctx.closePath()
  }
  ctx.save()
  shadow(ctx, css(pal.shadowInk, 0.4), b.w * 0.07, 0, b.w * 0.03)
  ctx.fillStyle = css(cloth)
  shape()
  ctx.fill()
  ctx.restore()

  ctx.save()
  shape()
  ctx.clip()
  const k = ctx.getTransform().a || 1
  const c = makeCanvas(Math.ceil(b.w * k), Math.ceil(b.h * k))
  cotton(c.getContext('2d')!, c.width, c.height, cloth, pal, 0.1, 0)
  ctx.drawImage(c, b.x, b.y, b.w, b.h)
  c.width = 0
  // the dark mouth, then the folded hem
  const lip = Math.min(b.h * 0.2, b.w * 0.16)
  const g = ctx.createLinearGradient(0, b.y, 0, b.y + lip * 1.7)
  g.addColorStop(0, css(pal.shadowInk, 0.62))
  g.addColorStop(1, css(pal.shadowInk, 0))
  ctx.fillStyle = g
  ctx.fillRect(b.x, b.y, b.w, lip * 1.7)
  ctx.restore()

  const rand = rng(seed)
  const w = Math.max(1.6, Math.min(b.w, 90) * 0.032)
  const d = w * 2.6
  const [l, r, y0, y1, rad] = [b.x + d, b.x + b.w - d, b.y + d * 0.8, b.y + b.h - d, Math.max(2, b.r - d)]
  // walk the seam: down, round, along, round, up
  const pts: [number, number][] = []
  for (let y = y0; y < y1 - rad; y += 2) pts.push([l, y])
  for (let a = 0; a <= 12; a++) pts.push([l + rad - Math.cos((a / 12) * (Math.PI / 2)) * rad, y1 - rad + Math.sin((a / 12) * (Math.PI / 2)) * rad])
  for (let x = l + rad; x < r - rad; x += 2) pts.push([x, y1])
  for (let a = 0; a <= 12; a++) pts.push([r - rad + Math.sin((a / 12) * (Math.PI / 2)) * rad, y1 - rad + Math.cos((a / 12) * (Math.PI / 2)) * rad])
  for (let y = y1 - rad; y > y0; y -= 2) pts.push([r, y])
  const seam: Stitch[] = []
  let from = pts[0]
  let run = 0
  let on = true
  for (let i = 1; i < pts.length; i++) {
    run += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])
    if (run < w * (on ? 3.1 : 1.9)) continue
    if (on) seam.push([...from, ...pts[i]])
    on = !on
    from = pts[i]
    run = 0
  }
  drawStitches(ctx, seam, { color: thread, width: w, pal, rand, shadow: 0.7, twist: w > 2.4 })
}

export function drawBoard(ctx: Ctx, l: Layout, theme: Theme, nearSeat: number) {
  const pal = PALETTE[theme]
  ctx.save()
  ctx.beginPath()
  rr(ctx, l.inner)
  ctx.fillStyle = theme === 'light' ? 'rgba(255, 253, 246, 0.5)' : 'rgba(255, 226, 190, 0.06)'
  ctx.fill()
  ctx.restore()
  const thread = (side: number) => pal.seats[side ? 1 - nearSeat : nearSeat]
  const cloth = CLOTH[theme]
  l.pits.forEach((b, i) => drawPocket(ctx, b, thread(i < 6 ? 0 : 1), cloth, pal, i + 1))
  l.stores.forEach((b, i) => drawPocket(ctx, b, thread(i), mix(cloth, pal.shadeMix, 0.22), pal, i + 40))
  drawRimShadow(ctx, l, pal)
  drawFrame(ctx, l, pal, rng(7))
}
