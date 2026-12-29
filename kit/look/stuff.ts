// Five materials. Each knows how to be a line, a shape, a card, a square, a piece and a frame.
import { inset, rr, rrect, type Frame } from '../render/hoop'
import type { Palette } from '../render/palette'
import { closed, css, mix, rng, shadow, type Ctx, type RGB } from '../render/thread'
import { disc, groove, lineOf, mould, rod, rub, trace } from './tools'
import type { LookId, Stuff } from './types'

type Box4 = [number, number, number, number]
const ringBox = (l: Frame): Box4 => [l.hoop.x, l.hoop.y, l.hoop.w, l.hoop.h]
/** The band between the outside of the frame and the board. */
const band = (l: Frame) => (c: Ctx) => {
  c.beginPath()
  rr(c, l.hoop)
  rr(c, inset(l.hoop, l.wood))
  c.fill('evenodd')
}
const sweep = (c: Ctx, [x, y, w, h]: Box4, stops: [number, string][]) => {
  const g = c.createLinearGradient(x, y, x + w, y + h)
  stops.forEach(([t, s]) => g.addColorStop(t, s))
  c.fillStyle = g
  c.fillRect(x, y, w, h)
}
/** Rounded square, with a hair of space round it. */
const block = (x: number, y: number, w: number, h: number, gap: number, r: number) => (c: Ctx) => {
  c.beginPath()
  rrect(c, x + gap, y + gap, w - gap * 2, h - gap * 2, r)
  c.fill()
}
const curb = (ctx: Ctx, x: number, y: number, w: number, h: number, lw: number, pal: Palette, hi: number, lo: number) => {
  // light along the top and left, shade along the others
  ctx.fillStyle = css(pal.lightMix, hi)
  ctx.fillRect(x, y, w, lw)
  ctx.fillRect(x, y + lw, lw, h - lw)
  ctx.fillStyle = css(pal.shadeMix, lo)
  ctx.fillRect(x + lw, y + h - lw, w - lw, lw)
  ctx.fillRect(x + w - lw, y + lw, lw, h - lw * 2)
}

// ---------- wood: veneer, inlay and turned discs ----------

const wood: Stuff = {
  line(ctx, s, o) {
    const l = lineOf(s, o.whole)
    if (o.twist === false || closed.has(s)) return groove(ctx, l, o.width * 0.8, o.color, o.pal, closed.has(s) ? 0.55 : 0.8)
    rod(ctx, l, o.width, o.color, o.pal, { hi: 0.4, lo: 0.42, shadow: 0.9 })
  },
  solid(ctx, w, h, paint, color, pal) {
    mould(ctx, [0, 0, w, h], paint, color, pal, { edge: Math.max(0.8, w * 0.011), hi: 0.5, lo: 0.5, lift: w * 0.014, body: (c) => rub(c, 'wood', pal, [0, 0, w, h], w * 1.7, { strength: 0.8 }) })
  },
  slab(ctx, w, h, color, pal, r) {
    mould(ctx, [0, 0, w, h], block(0, 0, w, h, 0, r), color, pal, { edge: w * 0.012, hi: 0.6, lo: 0.4, lift: 0, body: (c) => rub(c, 'wood', pal, [0, 0, w, h], h * 1.5, { turn: h > w * 1.1, strength: 0.6 }) })
  },
  tile(ctx, x, y, w, h, color, pal, rand, alpha) {
    ctx.save()
    ctx.globalAlpha *= alpha
    ctx.fillStyle = css(mix(color, rand() < 0.5 ? pal.shadeMix : pal.lightMix, rand() * 0.07))
    ctx.fillRect(x, y, w, h)
    rub(ctx, 'wood', pal, [x, y, w, h], Math.max(w, 26) * 3.4, { at: [rand() * 999, rand() * 999], strength: Math.min(0.75, 0.3 + w / 90) })
    curb(ctx, x, y, w, h, Math.max(0.6, w * 0.018), pal, 0.26, 0.3)
    ctx.restore()
  },
  piece(ctx, x, y, R, color, pal, tone) {
    const box: Box4 = [x - R * 1.1, y - R * 1.1, R * 2.2, R * 2.2]
    mould(ctx, box, (c) => (disc(c, x, y, R), c.fill()), color, pal, {
      edge: R * 0.09, soft: R * 0.13, hi: 0.55, lo: 0.6, lift: R * 0.13,
      body(c) {
        rub(c, 'wood', pal, box, R * 4.2, { at: [tone * 211, tone * 97], strength: 0.95 })
        // turned on a lathe
        c.lineWidth = Math.max(0.8, R * 0.05)
        for (const r of tone % 2 ? [0.74, 0.3] : [0.74, 0.6]) {
          disc(c, x + R * 0.025, y + R * 0.03, R * r)
          c.strokeStyle = css(pal.lightMix, 0.42)
          c.stroke()
          disc(c, x, y, R * r)
          c.strokeStyle = css(mix(color, pal.shadeMix, 0.62), 0.85)
          c.stroke()
        }
      },
    })
  },
  frame(ctx, l, pal) {
    const { hoop: b, wood: t } = l
    const box = ringBox(l)
    mould(ctx, box, band(l), pal.wood, pal, {
      edge: t * 0.13, soft: t * 0.22, hi: 0.55, lo: 0.6, lift: t * 0.42,
      body(c) {
        // four rails, mitred at the corners, grain running along each
        const m = t * 2
        const rails: [number, number][][] = [
          [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w - m, b.y + m], [b.x + m, b.y + m]],
          [[b.x, b.y + b.h], [b.x + b.w, b.y + b.h], [b.x + b.w - m, b.y + b.h - m], [b.x + m, b.y + b.h - m]],
          [[b.x, b.y], [b.x, b.y + b.h], [b.x + m, b.y + b.h - m], [b.x + m, b.y + m]],
          [[b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x + b.w - m, b.y + b.h - m], [b.x + b.w - m, b.y + m]],
        ]
        rails.forEach((r, i) => {
          c.save()
          c.beginPath()
          r.forEach(([x, y], k) => (k ? c.lineTo(x, y) : c.moveTo(x, y)))
          c.closePath()
          c.clip()
          c.fillStyle = css(i % 2 ? pal.shadeMix : pal.lightMix, 0.07)
          c.fillRect(...box)
          rub(c, 'wood', pal, box, l.cell * 5, { turn: i > 1, at: [i * 37, i * 83], strength: 1.1 })
          c.restore()
        })
        c.lineWidth = Math.max(0.7, t * 0.05)
        c.strokeStyle = css(pal.woodDark, 0.75)
        c.beginPath()
        for (const [x, y, u, v] of [[b.x, b.y, 1, 1], [b.x + b.w, b.y, -1, 1], [b.x, b.y + b.h, 1, -1], [b.x + b.w, b.y + b.h, -1, -1]]) c.moveTo(x, y), c.lineTo(x + u * m, y + v * m)
        c.stroke()
      },
    })
    // a thin inlaid line, and dowels either side of each joint
    ctx.save()
    ctx.lineWidth = Math.max(0.8, t * 0.09)
    ctx.strokeStyle = css(pal.woodLight, 0.85)
    ctx.beginPath()
    rr(ctx, inset(b, t * 0.64))
    ctx.stroke()
    ctx.restore()
    for (const u of [0, 1]) for (const v of [0, 1]) peg(ctx, b.x + (u ? b.w - t * 1.9 : t * 1.9), b.y + (v ? b.h - t * 0.32 : t * 0.32), t * 0.15, pal.woodLight, pal)
  },
}
function peg(ctx: Ctx, x: number, y: number, r: number, color: RGB, pal: Palette) {
  disc(ctx, x, y, r)
  ctx.fillStyle = css(color)
  ctx.fill()
  ctx.lineWidth = r * 0.3
  ctx.strokeStyle = css(pal.woodDark, 0.8)
  ctx.stroke()
}

// ---------- plastic: moulded, glossy, a bit too bright ----------

const shine = (c: Ctx, x: number, y: number, r: number, pal: Palette, a = 0.75) => {
  c.save()
  c.translate(x, y)
  c.rotate(-0.72)
  const g = c.createLinearGradient(0, -r * 0.34, 0, r * 0.3)
  g.addColorStop(0, css(pal.lightMix, a))
  g.addColorStop(1, css(pal.lightMix, a * 0.12))
  c.fillStyle = g
  c.beginPath()
  c.ellipse(0, 0, r * 0.5, r * 0.22, 0, 0, 7)
  c.fill()
  c.restore()
}
const plastic: Stuff = {
  line(ctx, s, o) {
    const l = lineOf(s, o.whole)
    if (o.twist === false) return groove(ctx, l, o.width * 0.9, o.color, o.pal, 0.35)
    rod(ctx, l, o.width, o.color, o.pal, { hi: 0.85, lo: 0.24, shadow: 0.9 })
  },
  solid(ctx, w, h, paint, color, pal) {
    mould(ctx, [0, 0, w, h], paint, color, pal, {
      edge: Math.max(0.9, w * 0.016), soft: w * 0.026, hi: 0.95, lo: 0.36, lift: w * 0.016,
      body: (c) => sweep(c, [0, 0, w, h], [[0, css(pal.lightMix, 0.26)], [0.42, css(pal.lightMix, 0.04)], [0.6, css(pal.shadeMix, 0)], [1, css(pal.shadeMix, 0.16)]]),
    })
  },
  slab(ctx, w, h, color, pal, r) {
    mould(ctx, [0, 0, w, h], block(0, 0, w, h, 0, r * 1.25), color, pal, {
      edge: w * 0.02, soft: w * 0.03, hi: 0.95, lo: 0.22, lift: 0,
      body(c) {
        // one hard slash of light across the face
        c.fillStyle = css(pal.lightMix, 0.13)
        c.beginPath()
        c.moveTo(0, h * 0.5), c.lineTo(w, h * 0.12), c.lineTo(w, 0), c.lineTo(0, 0)
        c.fill()
      },
    })
  },
  tile(ctx, x, y, w, h, color, pal, _rand, alpha) {
    const gap = Math.min(w, h) * 0.022
    ctx.save()
    ctx.globalAlpha *= alpha
    ctx.fillStyle = css(mix(color, pal.shadeMix, 0.3))
    ctx.fillRect(x, y, w, h)
    ctx.fillStyle = css(mix(color, pal.lightMix, 0.55))
    block(x, y, w, h, gap, w * 0.12)(ctx)
    ctx.fillStyle = css(mix(color, pal.shadeMix, 0.1))
    block(x + gap * 0.8, y + gap * 0.8, w - gap * 0.8, h - gap * 0.8, gap, w * 0.12)(ctx)
    const g = ctx.createLinearGradient(x, y, x, y + h)
    g.addColorStop(0, css(mix(color, pal.lightMix, 0.13)))
    g.addColorStop(1, css(color))
    ctx.fillStyle = g
    block(x + gap * 0.9, y + gap * 0.9, w - gap * 1.8, h - gap * 1.8, gap, w * 0.11)(ctx)
    ctx.restore()
  },
  piece(ctx, x, y, R, color, pal, tone) {
    const box: Box4 = [x - R * 1.1, y - R * 1.1, R * 2.2, R * 2.2]
    mould(ctx, box, (c) => (disc(c, x, y, R), c.fill()), color, pal, {
      edge: R * 0.08, soft: R * 0.1, hi: 0.95, lo: 0.42, lift: R * 0.12,
      body: (c) => sweep(c, box, [[0, css(pal.lightMix, 0.2)], [0.5, css(pal.lightMix, 0)], [1, css(pal.shadeMix, 0.14)]]),
    })
    // a dish with a raised badge in the middle: a ring, or a stud
    const dish = R * 0.72
    ctx.save()
    disc(ctx, x, y, dish)
    ctx.clip()
    sweep(ctx, [x - dish, y - dish, dish * 2, dish * 2], [[0, css(mix(color, pal.shadeMix, 0.32))], [0.55, css(mix(color, pal.shadeMix, 0.05))], [1, css(mix(color, pal.lightMix, 0.22))]])
    ctx.restore()
    const badge = (c: Ctx) => {
      disc(c, x, y, R * (tone % 2 ? 0.34 : 0.48))
      if (tone % 2 === 0) c.arc(x, y, R * 0.24, 0, Math.PI * 2, true)
      c.fill('evenodd')
    }
    mould(ctx, box, badge, mix(color, pal.lightMix, 0.08), pal, { edge: R * 0.05, soft: R * 0.06, hi: 0.95, lo: 0.35, lift: R * 0.05 })
    shine(ctx, x - R * 0.5, y - R * 0.56, R * 0.5, pal, 0.85)
  },
  frame(ctx, l, pal) {
    const t = l.wood
    mould(ctx, ringBox(l), band(l), pal.wood, pal, {
      edge: t * 0.16, soft: t * 0.2, hi: 0.9, lo: 0.45, lift: t * 0.45,
      body: (c) => sweep(c, ringBox(l), [[0, css(pal.lightMix, 0.16)], [0.5, css(pal.lightMix, 0)], [1, css(pal.shadeMix, 0.2)]]),
    })
    ctx.save()
    ctx.lineWidth = t * 0.13
    ctx.lineCap = 'round'
    ctx.strokeStyle = css(pal.lightMix, 0.62)
    ctx.beginPath()
    const b = inset(l.hoop, t * 0.32)
    ctx.moveTo(b.x + b.r, b.y), ctx.lineTo(b.x + b.w * 0.36, b.y)
    ctx.moveTo(b.x + b.w * 0.4, b.y), ctx.lineTo(b.x + b.w * 0.44, b.y)
    ctx.stroke()
    ctx.restore()
    // three studs on top
    for (const i of [-1, 0, 1]) {
      const s = t * 0.62
      const x = l.hoop.x + l.hoop.w / 2 + i * s * 1.7
      mould(ctx, [x - s, l.hoop.y - s, s * 2, s * 1.4], (c) => (c.beginPath(), rrect(c, x - s * 0.62, l.hoop.y - s * 0.5, s * 1.24, s * 0.8, s * 0.18), c.fill()), pal.wood, pal, { edge: s * 0.1, hi: 0.9, lo: 0.3, lift: 0 })
    }
  },
}

// ---------- paper: cut out and layered, drawn on by hand ----------

const cut = { edge: 0.35, soft: 0.5, hi: 0.5, lo: 0.1 }
const paper: Stuff = {
  line(ctx, s, o) {
    // a pen, gone over twice
    const rand = rng(s.length + 3)
    const w = o.width
    const j = () => (rand() - 0.5) * w * 0.55
    ctx.save()
    ctx.lineCap = ctx.lineJoin = 'round'
    const l = lineOf(s, o.whole)
    const thin = o.twist === false || closed.has(s)
    const ink = mix(o.color, o.pal.shadeMix, thin ? 0.22 : 0.06)
    for (const [k, a] of thin ? [[0.6, 0.75]] : [[0.86, 0.9], [0.5, 0.55]]) trace(ctx, l.map(([a1, b1, a2, b2]) => [a1 + j(), b1 + j(), a2 + j(), b2 + j()] as const), w * k, css(ink, a))
    ctx.restore()
  },
  solid(ctx, w, h, paint, color, pal) {
    mould(ctx, [0, 0, w, h], paint, color, pal, { ...cut, edge: Math.max(0.5, w * 0.004), soft: w * 0.004, lift: w * 0.02, dim: 0.34, body: (c) => rub(c, 'paper', pal, [0, 0, w, h], Math.min(256, w * 1.4), { strength: 0.8 }) })
  },
  slab(ctx, w, h, color, pal, r) {
    mould(ctx, [0, 0, w, h], block(0, 0, w, h, 0, r * 0.45), color, pal, { ...cut, edge: w * 0.004, soft: w * 0.006, lo: 0.22, lift: 0, body: (c) => rub(c, 'paper', pal, [0, 0, w, h], Math.min(256, w * 1.2), { strength: 0.9 }) })
  },
  tile(ctx, x, y, w, h, color, pal, rand, alpha) {
    ctx.save()
    ctx.globalAlpha *= alpha
    shadow(ctx, css(pal.shadowInk, 0.3), w * 0.05, w * 0.012, w * 0.025)
    ctx.fillStyle = css(mix(color, rand() < 0.5 ? pal.shadeMix : pal.lightMix, rand() * 0.045))
    ctx.fillRect(x, y, w, h)
    ctx.shadowColor = 'transparent'
    rub(ctx, 'paper', pal, [x, y, w, h], 170, { at: [rand() * 200, rand() * 200], strength: 0.8 })
    ctx.restore()
  },
  piece(ctx, x, y, R, color, pal, tone) {
    const rand = rng(tone * 13 + 5)
    // scissors never go quite round
    const snip = (cx: number, cy: number, r: number, n: number) => (c: Ctx) => {
      c.beginPath()
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + tone
        const k = r * (1 + (rand() - 0.5) * 0.045)
        c.lineTo(cx + Math.cos(a) * k, cy + Math.sin(a) * k)
      }
      c.closePath()
      c.fill()
    }
    const box: Box4 = [x - R * 1.15, y - R * 1.15, R * 2.3, R * 2.3]
    const body = (c: Ctx) => rub(c, 'paper', pal, box, Math.min(256, R * 4), { strength: 0.8 })
    const lay = (paint: (c: Ctx) => void, col: RGB) => mould(ctx, box, paint, col, pal, { ...cut, edge: R * 0.012, soft: R * 0.02, lift: R * 0.1, dim: 0.42, body })
    lay(snip(x, y, R * 0.99, 26), color)
    lay(snip(x - R * 0.02, y - R * 0.02, R * 0.72, 22), mix(color, pal.lightMix, 0.3))
    if (tone % 2) lay(snip(x, y, R * 0.36, 14), mix(color, pal.shadeMix, 0.12))
    else lay((c) => { // a little star
      c.beginPath()
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2 - Math.PI / 2
        const r = R * (i % 2 ? 0.2 : 0.46)
        c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r)
      }
      c.fill()
    }, mix(color, pal.shadeMix, 0.12))
  },
  frame(ctx, l, pal) {
    const { hoop: b, wood: t } = l
    const rand = rng(4)
    // torn card, with a paler torn edge showing
    const torn = (d: number, rough: number, r = rand) => (c: Ctx) => {
      const o = inset(b, d)
      const i = inset(b, t)
      c.beginPath()
      const step = t * 0.34
      const walk = (x1: number, y1: number, x2: number, y2: number) => {
        const n = Math.max(2, Math.round(Math.hypot(x2 - x1, y2 - y1) / step))
        for (let k = 0; k < n; k++) c.lineTo(x1 + ((x2 - x1) * k) / n + (r() - 0.5) * rough, y1 + ((y2 - y1) * k) / n + (r() - 0.5) * rough)
      }
      const e = o.r * 0.3
      walk(o.x + e, o.y, o.x + o.w - e, o.y), walk(o.x + o.w, o.y + e, o.x + o.w, o.y + o.h - e), walk(o.x + o.w - e, o.y + o.h, o.x + e, o.y + o.h), walk(o.x, o.y + o.h - e, o.x, o.y + e)
      c.closePath()
      rr(c, i)
      c.fill('evenodd')
    }
    const box: Box4 = [b.x - t * 0.2, b.y - t * 0.2, b.w + t * 0.4, b.h + t * 0.4]
    const body = (c: Ctx) => rub(c, 'paper', pal, box, 256, { strength: 1.1 })
    mould(ctx, box, torn(t * 0.02, t * 0.13), mix(pal.wood, pal.lightMix, 0.62), pal, { ...cut, edge: 0.4, lift: t * 0.3, dim: 0.4, body })
    mould(ctx, box, torn(t * 0.17, t * 0.12), pal.wood, pal, { ...cut, edge: 0.4, lift: 0, body })
    // held up with tape
    const [tw, th] = [t * 4.6, t * 1.35]
    ctx.save()
    ctx.translate(b.x + b.w / 2, b.y + t * 0.18)
    ctx.rotate(-0.035)
    shadow(ctx, css(pal.shadowInk, 0.25), t * 0.2, 0, t * 0.07)
    ctx.fillStyle = css(pal.seats[1], 0.86)
    ctx.beginPath()
    const zig = (x: number, dir: number) => {
      for (let i = 0; i <= 8; i++) ctx.lineTo(x + (i % 2 ? t * 0.12 : 0) * dir, (dir > 0 ? 1 : -1) * (-th / 2 + (th * i) / 8))
    }
    zig(tw / 2, 1), zig(-tw / 2, -1)
    ctx.closePath()
    ctx.fill()
    ctx.shadowColor = 'transparent'
    ctx.clip()
    ctx.fillStyle = css(pal.lightMix, 0.36)
    for (let x = -tw / 2 - th; x < tw / 2; x += t * 0.62) ctx.beginPath(), ctx.moveTo(x, th / 2), ctx.lineTo(x + th, -th / 2), ctx.lineTo(x + th + t * 0.26, -th / 2), ctx.lineTo(x + t * 0.26, th / 2), ctx.fill()
    ctx.restore()
  },
}

// ---------- metal: brushed, struck and bolted ----------

const polish = (c: Ctx, box: Box4, pal: Palette, k = 1) =>
  sweep(c, box, [[0, css(pal.lightMix, 0.5 * k)], [0.22, css(pal.lightMix, 0.05 * k)], [0.4, css(pal.shadeMix, 0.24 * k)], [0.52, css(pal.lightMix, 0.42 * k)], [0.66, css(pal.lightMix, 0)], [0.86, css(pal.shadeMix, 0.34 * k)], [1, css(pal.lightMix, 0.2 * k)]])
const metal: Stuff = {
  line(ctx, s, o) {
    const l = lineOf(s, o.whole)
    if (o.twist === false || closed.has(s)) return groove(ctx, l, o.width * 0.62, o.color, o.pal, closed.has(s) ? 0.6 : 1)
    rod(ctx, l, o.width * 0.92, o.color, o.pal, { hi: 0.95, lo: 0.6, shadow: 1.1 })
  },
  solid(ctx, w, h, paint, color, pal) {
    mould(ctx, [0, 0, w, h], paint, color, pal, {
      edge: Math.max(0.8, w * 0.013), soft: w * 0.012, hi: 0.95, lo: 0.7, lift: w * 0.014,
      body(c) {
        rub(c, 'metal', pal, [0, 0, w, h], w, { strength: 0.6 })
        polish(c, [0, 0, w, h], pal, 0.6)
      },
    })
  },
  slab(ctx, w, h, color, pal, r) {
    mould(ctx, [0, 0, w, h], block(0, 0, w, h, 0, r * 0.7), color, pal, {
      edge: w * 0.011, soft: w * 0.01, hi: 0.95, lo: 0.5, lift: 0,
      body(c) {
        rub(c, 'metal', pal, [0, 0, w, h], Math.max(w, 120), { strength: 0.75 })
        polish(c, [0, 0, w, h], pal, 0.26)
      },
    })
  },
  tile(ctx, x, y, w, h, color, pal, rand, alpha) {
    ctx.save()
    ctx.globalAlpha *= alpha
    ctx.fillStyle = css(color)
    ctx.fillRect(x, y, w, h)
    // brushed one way, then the other, like a turned plate
    const turn = (Math.round(x / w) + Math.round(y / h)) % 2 === 1
    rub(ctx, 'metal', pal, [x, y, w, h], 230, { turn, at: [rand() * 300, rand() * 300], strength: 0.85 })
    const g = turn ? ctx.createLinearGradient(x, y, x + w, y) : ctx.createLinearGradient(x, y, x, y + h)
    g.addColorStop(0, css(pal.shadeMix, 0.1))
    g.addColorStop(0.45, css(pal.lightMix, 0.24))
    g.addColorStop(1, css(pal.shadeMix, 0.12))
    ctx.fillStyle = g
    ctx.fillRect(x, y, w, h)
    curb(ctx, x, y, w, h, Math.max(0.6, w * 0.018), pal, 0.5, 0.36)
    ctx.restore()
  },
  piece(ctx, x, y, R, color, pal, tone) {
    const box: Box4 = [x - R * 1.1, y - R * 1.1, R * 2.2, R * 2.2]
    mould(ctx, box, (c) => (disc(c, x, y, R), c.fill()), color, pal, {
      edge: R * 0.05, soft: R * 0.05, hi: 0.95, lo: 0.75, lift: R * 0.13,
      body(c) {
        // turned on a lathe: light fans out from the middle
        const fan = c.createConicGradient?.(0.35, x, y)
        if (fan) {
          for (const [t, v] of [[0, 0.1], [0.1, 0.42], [0.2, -0.34], [0.36, 0.05], [0.5, 0.1], [0.62, 0.62], [0.74, -0.3], [0.9, -0.1], [1, 0.1]]) fan.addColorStop(t, css(v > 0 ? pal.lightMix : pal.shadeMix, Math.abs(v)))
          c.fillStyle = fan
          c.fillRect(...box)
        } else polish(c, box, pal, 0.8)
        // milled edge
        c.strokeStyle = css(pal.shadeMix, 0.42)
        c.lineWidth = Math.max(0.6, R * 0.03)
        c.beginPath()
        for (let i = 0; i < 52; i++) {
          const a = (i / 52) * Math.PI * 2
          c.moveTo(x + Math.cos(a) * R * 0.89, y + Math.sin(a) * R * 0.89)
          c.lineTo(x + Math.cos(a) * R, y + Math.sin(a) * R)
        }
        c.stroke()
        for (const r of [0.84, 0.72]) {
          disc(c, x + R * 0.02, y + R * 0.025, R * r)
          c.lineWidth = R * 0.035
          c.strokeStyle = css(pal.lightMix, 0.6)
          c.stroke()
          disc(c, x, y, R * r)
          c.strokeStyle = css(pal.shadeMix, 0.5)
          c.stroke()
        }
      },
    })
    const badge = (c: Ctx) => {
      c.beginPath()
      const n = tone % 2 ? 6 : 4
      for (let i = 0; i < n * 2; i++) {
        const a = (i / (n * 2)) * Math.PI * 2 - Math.PI / 2
        const r = R * (tone % 2 ? 0.4 : i % 2 ? 0.2 : 0.5)
        if (tone % 2 && i % 2) continue
        c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r)
      }
      c.closePath()
      if (tone % 2) c.moveTo(x + R * 0.18, y), c.arc(x, y, R * 0.18, 0, Math.PI * 2)
      c.fill('evenodd')
    }
    mould(ctx, box, badge, mix(color, pal.lightMix, 0.16), pal, { edge: R * 0.04, soft: R * 0.035, hi: 0.95, lo: 0.7, lift: R * 0.035 })
  },
  frame(ctx, l, pal) {
    const { hoop: b, wood: t } = l
    const box = ringBox(l)
    mould(ctx, box, band(l), pal.wood, pal, {
      edge: t * 0.09, soft: t * 0.08, hi: 0.95, lo: 0.75, lift: t * 0.45,
      body(c) {
        rub(c, 'metal', pal, box, 260, { strength: 0.8 })
        polish(c, box, pal, 0.55)
      },
    })
    ctx.save()
    ctx.lineWidth = Math.max(0.7, t * 0.05)
    for (const [d, s] of [[0.79, css(pal.lightMix, 0.7)], [0.75, css(pal.shadeMix, 0.6)]] as const) {
      ctx.strokeStyle = s
      ctx.beginPath()
      rr(ctx, inset(b, t * d))
      ctx.stroke()
    }
    ctx.restore()
    // bolts: corners and middles
    const r = t * 0.24
    const e = t * 0.4
    const c2 = b.r * 0.42
    const at: [number, number, number][] = [[b.x + c2, b.y + c2, 0.3], [b.x + b.w - c2, b.y + c2, 1.1], [b.x + c2, b.y + b.h - c2, 2], [b.x + b.w - c2, b.y + b.h - c2, 0.8], [b.x + b.w / 2, b.y + e, 0.1], [b.x + b.w / 2, b.y + b.h - e, 1.7], [b.x + e, b.y + b.h / 2, 0.6], [b.x + b.w - e, b.y + b.h / 2, 2.4]]
    for (const [x, y, a] of at) {
      mould(ctx, [x - r * 1.4, y - r * 1.4, r * 2.8, r * 2.8], (c) => (disc(c, x, y, r), c.fill()), pal.brass, pal, { edge: r * 0.22, soft: r * 0.26, hi: 0.9, lo: 0.7, lift: r * 0.3 })
      ctx.save()
      ctx.lineWidth = r * 0.26
      ctx.strokeStyle = css(pal.brassDark)
      ctx.beginPath()
      ctx.moveTo(x - Math.cos(a) * r * 0.66, y - Math.sin(a) * r * 0.66)
      ctx.lineTo(x + Math.cos(a) * r * 0.66, y + Math.sin(a) * r * 0.66)
      ctx.stroke()
      ctx.restore()
    }
  },
}

// ---------- water: beads and jelly over a pool ----------

/** Light comes in at the top left and gathers at the bottom right. */
const gather = (c: Ctx, [x, y, w, h]: Box4, color: RGB, pal: Palette, k = 1) => {
  const g = c.createRadialGradient(x + w * 0.68, y + h * 0.74, 0, x + w * 0.55, y + h * 0.55, Math.max(w, h) * 0.72)
  g.addColorStop(0, css(mix(color, pal.lightMix, 0.62), 0.95 * k))
  g.addColorStop(0.42, css(mix(color, pal.lightMix, 0.16), 0.5 * k))
  g.addColorStop(1, css(mix(color, pal.shadeMix, 0.42), 0.55 * k))
  c.fillStyle = g
  c.fillRect(x, y, w, h)
}
const glint = (c: Ctx, x: number, y: number, r: number, pal: Palette) => {
  c.save()
  c.fillStyle = css(pal.lightMix, 0.95)
  c.translate(x, y)
  c.rotate(-0.8)
  c.beginPath()
  c.ellipse(0, 0, r * 0.26, r * 0.13, 0, 0, 7)
  c.fill()
  c.beginPath()
  c.arc(-r * 0.4, r * 0.02, r * 0.055, 0, 7)
  c.fill()
  c.restore()
}
const water: Stuff = {
  line(ctx, s, o) {
    const l = lineOf(s, o.whole)
    const w = o.width
    ctx.save()
    ctx.lineCap = ctx.lineJoin = 'round'
    if (o.twist === false || closed.has(s)) {
      trace(ctx, l, w * 0.85, css(mix(o.color, o.pal.lightMix, 0.72), closed.has(s) ? 0.7 : 0.6))
      ctx.restore()
      return
    }
    trace(ctx, l, w * 1.05, css(o.pal.shadowInk, 0.2), w * 0.16, w * 0.34)
    trace(ctx, l, w, css(mix(o.color, o.pal.shadeMix, 0.24), 0.95))
    trace(ctx, l, w * 0.62, css(mix(o.color, o.pal.lightMix, 0.26)), w * 0.08, w * 0.1)
    trace(ctx, l, w * 0.2, css(o.pal.lightMix, 0.9), -w * 0.2, -w * 0.22)
    ctx.restore()
  },
  solid(ctx, w, h, paint, color, pal) {
    mould(ctx, [0, 0, w, h], paint, color, pal, { edge: Math.max(0.9, w * 0.016), soft: w * 0.028, hi: 0.7, lo: 0.34, glass: true, lift: w * 0.018, dim: 0.3, body: (c) => gather(c, [0, 0, w, h], color, pal, 0.55) })
    // the surface: a thin bright skin on the lit side
    mould(ctx, [0, 0, w, h], paint, color, pal, { edge: Math.max(0.6, w * 0.007), soft: w * 0.005, hi: 0.95, lo: 0, lift: 0, alpha: 0.55, body: (c) => gather(c, [0, 0, w, h], color, pal, 0.55) })
  },
  slab(ctx, w, h, color, pal, r) {
    mould(ctx, [0, 0, w, h], block(0, 0, w, h, 0, r * 1.5), color, pal, {
      edge: w * 0.014, soft: w * 0.03, hi: 0.95, lo: 0.3, glass: true, lift: 0,
      body(c) {
        sweep(c, [0, 0, w, h], [[0, css(mix(color, pal.seats[3], 0.24), 0.8)], [0.6, css(color, 0)], [1, css(pal.lightMix, 0.5)]])
        rub(c, 'water', pal, [0, 0, w, h], w * 1.3, { alpha: 0.55 })
      },
    })
    ctx.save()
    ctx.lineWidth = w * 0.016
    ctx.strokeStyle = css(pal.lightMix, 0.9)
    ctx.beginPath()
    rrect(ctx, w * 0.02, w * 0.02, w * 0.96, h - w * 0.04, r * 1.35)
    ctx.stroke()
    ctx.restore()
  },
  tile(ctx, x, y, w, h, color, pal, rand, alpha) {
    ctx.save()
    ctx.globalAlpha *= alpha
    ctx.globalAlpha *= 0.86
    ctx.fillStyle = css(color)
    block(x, y, w, h, Math.min(w, h) * 0.018, w * 0.1)(ctx)
    ctx.clip()
    rub(ctx, 'water', pal, [x, y, w, h], 210, { at: [x * 0.12 + rand() * 0, y * 0.12], alpha: 0.6 })
    const g = ctx.createLinearGradient(x, y, x + w, y + h)
    g.addColorStop(0, css(pal.shadeMix, 0.13))
    g.addColorStop(0.5, css(pal.lightMix, 0))
    g.addColorStop(1, css(pal.lightMix, 0.32))
    ctx.fillStyle = g
    ctx.fillRect(x, y, w, h)
    ctx.restore()
  },
  piece(ctx, x, y, R, color, pal, tone) {
    const box: Box4 = [x - R * 1.1, y - R * 1.1, R * 2.2, R * 2.2]
    mould(ctx, box, (c) => (disc(c, x, y, R * 0.98), c.fill()), color, pal, {
      edge: R * 0.07, soft: R * 0.16, hi: 0.5, lo: 0.5, glass: true, lift: R * 0.16, dim: 0.36,
      body(c) {
        gather(c, box, color, pal)
        // something caught inside: a bubble, or three
        const dots = tone % 2 ? [[0, 0.02, 0.26]] : [[-0.1, 0.12, 0.17], [0.2, -0.04, 0.12], [0.1, 0.34, 0.09]]
        for (const [a, b, r] of dots) {
          disc(c, x + a * R, y + b * R, r * R)
          c.fillStyle = css(pal.lightMix, 0.24)
          c.fill()
          c.lineWidth = R * 0.035
          c.strokeStyle = css(pal.lightMix, 0.8)
          c.stroke()
        }
      },
    })
    ctx.save()
    ctx.lineCap = 'round'
    ctx.lineWidth = R * 0.05
    ctx.strokeStyle = css(pal.lightMix, 0.55)
    ctx.beginPath()
    ctx.arc(x, y, R * 0.86, 0.25, 1.35)
    ctx.stroke()
    ctx.restore()
    glint(ctx, x - R * 0.42, y - R * 0.5, R, pal)
  },
  frame(ctx, l, pal) {
    const { hoop: b, wood: t } = l
    const box = ringBox(l)
    mould(ctx, box, band(l), pal.wood, pal, {
      edge: t * 0.16, soft: t * 0.34, hi: 0.95, lo: 0.42, glass: true, lift: t * 0.4, dim: 0.3, alpha: 0.9,
      body(c) {
        sweep(c, box, [[0, css(mix(pal.wood, pal.shadeMix, 0.3), 0.6)], [0.5, css(pal.wood, 0)], [1, css(pal.lightMix, 0.45)]])
        rub(c, 'water', pal, box, 190, { alpha: 0.9 })
      },
    })
    ctx.save()
    ctx.lineCap = 'round'
    ctx.strokeStyle = css(pal.lightMix, 0.92)
    ctx.lineWidth = t * 0.12
    const o = inset(b, t * 0.27)
    ctx.beginPath()
    rr(ctx, o)
    ctx.setLineDash([o.w * 0.4, o.w * 0.05, o.w * 0.05, o.w * 0.9, o.w * 0.2, o.w * 3])
    ctx.stroke()
    ctx.restore()
    // bubbles sitting on the rim
    const rand = rng(6)
    for (let i = 0; i < 7; i++) {
      const r = t * (0.14 + rand() * 0.24)
      const [x, y] = [b.x + b.w * (0.4 + i * 0.033 + rand() * 0.012), b.y + t * 0.1 - rand() * t * 0.36]
      disc(ctx, x, y, r)
      ctx.fillStyle = css(pal.lightMix, 0.35)
      ctx.fill()
      ctx.lineWidth = Math.max(0.6, r * 0.16)
      ctx.strokeStyle = css(pal.lightMix, 0.95)
      ctx.stroke()
      disc(ctx, x - r * 0.35, y - r * 0.35, r * 0.18)
      ctx.fillStyle = css(pal.lightMix)
      ctx.fill()
    }
  },
}

export const STUFF: Record<LookId, Stuff> = { wood, plastic, paper, metal, water }
