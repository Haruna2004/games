// The static layer: wooden hoop, taut linen inside it, and the maze couched in cord.
// Drawn once per resize.
import { DOOR, H, isWall, tileAt, T, W } from '../game/maze'
import { C } from './palette'
import { castShadow, cord, dark, ink, lite, mix, noShadow, rgba, rng, stitches, type Ctx, type Pt, type Seg } from './stitch'

/** Board layout in tile units. */
export const PAD = 0.38 // taut fabric beyond the maze edge
export const RING = 0.82 // hoop thickness
export const OUTSIDE = 0.2 // room for the hoop's shadow
export const CLASP = 0.55 // extra room on top for the brass clasp
export const SIDE = PAD + RING + OUTSIDE
export const BOARD_W = W + SIDE * 2
export const BOARD_H = H + SIDE * 2 + CLASP

export interface Geo {
  ts: number // tile size, device px
  ox: number // maze top-left, device px
  oy: number
  w: number // canvas size, device px
  h: number
}

export function geometry(ts: number): Geo {
  return {
    ts,
    ox: SIDE * ts,
    oy: (SIDE + CLASP) * ts,
    w: Math.round(BOARD_W * ts),
    h: Math.round(BOARD_H * ts),
  }
}

/** Inner fabric rectangle (inside the hoop), device px. */
export function fabricRect(g: Geo) {
  const p = PAD * g.ts
  return { x: g.ox - p, y: g.oy - p, w: W * g.ts + p * 2, h: H * g.ts + p * 2, r: g.ts * 1.1 }
}

export function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

export function drawBoard(ctx: Ctx, g: Geo) {
  ctx.clearRect(0, 0, g.w, g.h)
  drawFabric(ctx, g)
  drawMaze(ctx, g)
  drawHoop(ctx, g)
}

function drawFabric(ctx: Ctx, g: Geo) {
  const f = fabricRect(g)
  ctx.save()
  ctx.beginPath()
  roundRect(ctx, f.x, f.y, f.w, f.h, f.r)
  ctx.clip()
  // stretched cloth reads a little lighter and smoother
  ctx.fillStyle = C.taut
  ctx.fillRect(f.x, f.y, f.w, f.h)
  // tension shading: cloth dips toward the rim
  const t = g.ts
  ctx.lineWidth = t * 0.9
  for (let i = 0; i < 4; i++) {
    ctx.strokeStyle = ink(0.05 - i * 0.011)
    ctx.beginPath()
    roundRect(ctx, f.x + i * t * 0.18, f.y + i * t * 0.18, f.w - i * t * 0.36, f.h - i * t * 0.36, f.r)
    ctx.stroke()
  }
  ctx.restore()
}

// ---------- maze ----------

const wall = (x: number, y: number) => isWall(x, y)

/** Is the straight cord between two neighbouring wall tiles on the outline of a block? */
function edge(x1: number, y1: number, x2: number, y2: number) {
  if (!wall(x1, y1) || !wall(x2, y2)) return false
  if (y1 === y2) {
    const above = wall(x1, y1 - 1) && wall(x2, y2 - 1)
    const below = wall(x1, y1 + 1) && wall(x2, y2 + 1)
    return !(above && below)
  }
  const left = wall(x1 - 1, y1) && wall(x2 - 1, y2)
  const right = wall(x1 + 1, y1) && wall(x2 + 1, y2)
  return !(left && right)
}

/** Cord polylines in tile units (centre of tile x is x + 0.5). */
export function cordLines(): Pt[][] {
  const pieces: Pt[][] = []
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (!wall(x, y)) continue
      const n = edge(x, y - 1, x, y) // links: up, left, down, right
      const l = edge(x - 1, y, x, y)
      const d = edge(x, y, x, y + 1)
      const r = edge(x, y, x + 1, y)
      const cx = x + 0.5
      const cy = y + 0.5
      const mids: Record<string, Pt> = { n: [cx, y], s: [cx, y + 1], w: [x, cy], e: [x + 1, cy] }
      const links = [n && 'n', l && 'w', d && 's', r && 'e'].filter(Boolean) as string[]
      // inner corners of solid blocks have no links but still need a short joint
      if (links.length === 2 && !((n && d) || (l && r))) {
        // rounded corner: quarter arc around the tile corner they share
        const [a, b] = links
        const kx = a === 'e' || b === 'e' ? x + 1 : x
        const ky = a === 's' || b === 's' ? y + 1 : y
        const p0 = mids[a]
        const p1 = mids[b]
        const a0 = Math.atan2(p0[1] - ky, p0[0] - kx)
        let a1 = Math.atan2(p1[1] - ky, p1[0] - kx)
        while (a1 - a0 > Math.PI) a1 -= Math.PI * 2
        while (a0 - a1 > Math.PI) a1 += Math.PI * 2
        const pts: Pt[] = []
        for (let i = 0; i <= 8; i++) {
          const a = a0 + ((a1 - a0) * i) / 8
          pts.push([kx + Math.cos(a) * 0.5, ky + Math.sin(a) * 0.5])
        }
        pieces.push(pts)
      } else if (links.length === 2) {
        pieces.push([mids[links[0]], mids[links[1]]])
      } else {
        for (const k of links) pieces.push([[cx, cy], mids[k]])
      }
    }
  }
  return chain(pieces)
}

/** Join pieces end to end where exactly two meet, so the twist runs on unbroken. */
function chain(pieces: Pt[][]): Pt[][] {
  const key = (p: Pt) => `${Math.round(p[0] * 100)},${Math.round(p[1] * 100)}`
  const at = new Map<string, number[]>()
  pieces.forEach((p, i) => {
    for (const end of [p[0], p[p.length - 1]]) {
      const k = key(end)
      at.set(k, [...(at.get(k) ?? []), i])
    }
  })
  const used = new Uint8Array(pieces.length)
  const out: Pt[][] = []
  const extend = (line: Pt[]) => {
    for (;;) {
      const end = line[line.length - 1]
      const ids = at.get(key(end)) ?? []
      if (ids.length !== 2) return
      const next = ids.find((i) => !used[i])
      if (next === undefined) return
      used[next] = 1
      const p = pieces[next]
      const fwd = key(p[0]) === key(end) ? p : [...p].reverse()
      line.push(...fwd.slice(1))
    }
  }
  pieces.forEach((p, i) => {
    if (used[i]) return
    used[i] = 1
    const line = [...p]
    extend(line)
    line.reverse()
    extend(line)
    out.push(line)
  })
  return out
}

let cachedLines: Pt[][] | null = null

function drawMaze(ctx: Ctx, g: Geo) {
  const t = g.ts
  cachedLines ??= cordLines()
  const lines = cachedLines.map((l) => l.map(([x, y]) => [g.ox + x * t, g.oy + y * t] as Pt))
  cord(ctx, lines, { color: C.cord, w: t * 0.3, tack: C.couch, tackEvery: t * 0.92 })

  // pen door: loose basting stitches, meant to be pulled out
  if (tileAt(DOOR.x, DOOR.y) === T.Door) {
    const y = g.oy + (DOOR.y + 0.5) * t
    const x0 = g.ox + (DOOR.x - 0.5) * t
    const segs: Seg[] = []
    const n = 3
    const len = (t * 2) / n
    for (let i = 0; i < n; i++) segs.push([x0 + i * len + len * 0.18, y, x0 + (i + 1) * len - len * 0.18, y])
    stitches(ctx, segs, { color: C.basting, w: t * 0.13, rand: rng(4), holes: true })
  }
}

// ---------- hoop ----------

function drawHoop(ctx: Ctx, g: Geo) {
  const t = g.ts
  const f = fabricRect(g)
  const ring = RING * t
  const ox = f.x - ring
  const oy = f.y - ring
  const ow = f.w + ring * 2
  const oh = f.h + ring * 2
  const orad = f.r + ring

  // inner ring peeks out as a thin darker band under the outer one
  ctx.save()
  ctx.beginPath()
  roundRect(ctx, f.x - t * 0.1, f.y - t * 0.1, f.w + t * 0.2, f.h + t * 0.2, f.r + t * 0.1)
  ctx.lineWidth = t * 0.14
  ctx.strokeStyle = rgba(C.woodDark, 0.6)
  ctx.stroke()
  ctx.restore()

  const ringPath = () => {
    ctx.beginPath()
    roundRect(ctx, ox, oy, ow, oh, orad)
    roundRect(ctx, f.x, f.y, f.w, f.h, f.r)
  }

  // drop shadow on the cloth
  ctx.save()
  castShadow(ctx, ink(0.42), t * 0.55, t * 0.12, t * 0.26)
  ringPath()
  ctx.fillStyle = rgba(C.wood)
  ctx.fill('evenodd')
  ctx.restore()

  ctx.save()
  ringPath()
  ctx.clip('evenodd')
  // base wood with a soft bevel: light outside top-left, darker toward the inner edge
  const lg = ctx.createLinearGradient(ox, oy, ox + ow, oy + oh)
  lg.addColorStop(0, rgba(C.woodLight))
  lg.addColorStop(0.45, rgba(C.wood))
  lg.addColorStop(1, rgba(dark(C.wood, 0.18)))
  ctx.fillStyle = lg
  ctx.fillRect(ox, oy, ow, oh)

  // grain: long wavy lines running round the ring
  const r = rng(12)
  ctx.lineWidth = Math.max(0.6, t * 0.035)
  for (let i = 0; i < 9; i++) {
    const inset = ring * (0.12 + 0.76 * (i / 8)) + (r() - 0.5) * ring * 0.06
    ctx.strokeStyle = rgba(C.grain, 0.1 + r() * 0.12)
    ctx.setLineDash([t * (2 + r() * 5), t * (0.4 + r() * 1.2)])
    ctx.lineDashOffset = r() * t * 6
    ctx.beginPath()
    roundRect(ctx, ox + inset, oy + inset, ow - inset * 2, oh - inset * 2, Math.max(1, orad - inset))
    ctx.stroke()
  }
  ctx.setLineDash([])

  // bevel highlights and inner shadow
  ctx.lineWidth = t * 0.09
  ctx.strokeStyle = rgba(C.woodLight, 0.85)
  ctx.beginPath()
  roundRect(ctx, ox + t * 0.07, oy + t * 0.07, ow - t * 0.14, oh - t * 0.14, orad - t * 0.07)
  ctx.stroke()
  ctx.lineWidth = t * 0.16
  ctx.strokeStyle = rgba(C.woodDark, 0.45)
  ctx.beginPath()
  roundRect(ctx, f.x - t * 0.06, f.y - t * 0.06, f.w + t * 0.12, f.h + t * 0.12, f.r + t * 0.06)
  ctx.stroke()
  ctx.lineWidth = t * 0.05
  ctx.strokeStyle = rgba(C.woodDark, 0.7)
  ctx.beginPath()
  roundRect(ctx, ox + t * 0.02, oy + t * 0.02, ow - t * 0.04, oh - t * 0.04, orad - t * 0.02)
  ctx.stroke()
  ctx.restore()

  drawClasp(ctx, g.w / 2, oy, t)
}

/** Brass tension clasp sitting on top of the hoop. */
function drawClasp(ctx: Ctx, cx: number, top: number, t: number) {
  const plateW = t * 0.62
  const plateH = t * 1.0
  const gap = t * 0.16
  const y = top - t * 0.42
  ctx.save()
  castShadow(ctx, ink(0.45), t * 0.3, t * 0.06, t * 0.14)
  for (const s of [-1, 1]) {
    const x = cx + s * (gap / 2 + plateW / 2) - plateW / 2
    const g = ctx.createLinearGradient(x, y, x + plateW, y + plateH)
    g.addColorStop(0, rgba(C.brassLight))
    g.addColorStop(0.5, rgba(C.brass))
    g.addColorStop(1, rgba(C.brassDark))
    ctx.fillStyle = g
    ctx.beginPath()
    roundRect(ctx, x, y, plateW, plateH, t * 0.12)
    ctx.fill()
  }
  noShadow(ctx)
  // screw through both plates
  const sy = y + plateH * 0.38
  const sw = plateW * 2 + gap + t * 0.5
  const sg = ctx.createLinearGradient(0, sy - t * 0.17, 0, sy + t * 0.17)
  sg.addColorStop(0, rgba(C.brassLight))
  sg.addColorStop(0.55, rgba(C.brass))
  sg.addColorStop(1, rgba(C.brassDark))
  ctx.fillStyle = sg
  ctx.beginPath()
  roundRect(ctx, cx - sw / 2, sy - t * 0.17, sw, t * 0.34, t * 0.17)
  ctx.fill()
  ctx.strokeStyle = rgba(C.brassDark, 0.6)
  ctx.lineWidth = Math.max(0.6, t * 0.035)
  ctx.beginPath()
  for (let i = 1; i < 9; i++) {
    const x = cx - sw / 2 + (sw * i) / 9
    ctx.moveTo(x, sy - t * 0.15)
    ctx.lineTo(x + t * 0.06, sy + t * 0.15)
  }
  ctx.stroke()
  // thumb nut on the right
  ctx.fillStyle = rgba(mix(C.brass, C.brassDark, 0.2))
  ctx.beginPath()
  roundRect(ctx, cx + sw / 2 - t * 0.05, sy - t * 0.27, t * 0.26, t * 0.54, t * 0.08)
  ctx.fill()
  ctx.fillStyle = rgba(lite(C.brassLight, 0.3), 0.7)
  ctx.fillRect(cx + sw / 2, sy - t * 0.22, t * 0.06, t * 0.44)
  ctx.restore()
}
