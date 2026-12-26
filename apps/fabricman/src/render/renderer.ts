// Three stacked canvases: board (hoop + maze, drawn on resize), pellets (erased as eaten),
// actors (cleared and redrawn every frame from pre-baked sprites).
import { DIE_TIME, type Game } from '../game/game'
import { BONUS_SPOT, pellets, UP } from '../game/maze'
import { BOARD_H, BOARD_W, drawBoard, fabricRect, geometry, roundRect, type Geo } from './board'
import { C, type RGB } from './palette'
import { makeSprites, MOUTHS, type Sprites } from './sprites'
import { backLine, ink, rgba, rng, stitches, type Pt } from './stitch'
import { drawStitchNumber, textCells } from './stitchfont'

export class Renderer {
  readonly el: HTMLDivElement
  private board: HTMLCanvasElement
  private dots: HTMLCanvasElement
  private actors: HTMLCanvasElement
  private ax: CanvasRenderingContext2D
  private g!: Geo
  private sp!: Sprites
  private drawn = new Uint8Array(pellets.length)
  private cssTile = 0
  private dpr = 1
  /** Pre-rendered pellet stitch (one X), stamped per pellet. */
  private pelletStamp!: HTMLCanvasElement

  constructor() {
    this.el = document.createElement('div')
    this.el.className = 'board'
    this.board = document.createElement('canvas')
    this.dots = document.createElement('canvas')
    this.actors = document.createElement('canvas')
    for (const c of [this.board, this.dots, this.actors]) this.el.append(c)
    this.ax = this.actors.getContext('2d')!
  }

  /** CSS px per tile at the current size. */
  get tile() {
    return this.cssTile
  }

  /** Forget the current drawing so the next fit() repaints everything (theme change). */
  redraw() {
    this.dpr = 0
  }

  /** Fit the board into a box of css px. Returns false if nothing changed. */
  fit(cssW: number, cssH: number): boolean {
    const dpr = Math.min(3, window.devicePixelRatio || 1)
    const tile = Math.max(6, Math.min(cssW / BOARD_W, cssH / BOARD_H))
    const ts = Math.floor(tile * dpr)
    if (this.g && ts === this.g.ts && dpr === this.dpr) return false
    this.dpr = dpr
    this.cssTile = ts / dpr
    this.g = geometry(ts)
    const cw = `${this.g.w / dpr}px`
    const ch = `${this.g.h / dpr}px`
    for (const c of [this.board, this.dots, this.actors]) {
      c.width = this.g.w
      c.height = this.g.h
      c.style.width = cw
      c.style.height = ch
    }
    this.el.style.width = cw
    this.el.style.height = ch
    drawBoard(this.board.getContext('2d')!, this.g)
    this.sp = makeSprites(ts)
    this.pelletStamp = this.makePelletStamp(ts)
    this.drawn.fill(0)
    const d = this.dots.getContext('2d')!
    d.clearRect(0, 0, this.g.w, this.g.h)
    return true
  }

  /** Where a tile centre lands inside the board element, css px. */
  tileToCss(x: number, y: number): [number, number] {
    return [(this.g.ox + (x + 0.5) * this.g.ts) / this.dpr, (this.g.oy + (y + 0.5) * this.g.ts) / this.dpr]
  }

  private makePelletStamp(ts: number) {
    const s = Math.ceil(ts)
    const c = document.createElement('canvas')
    c.width = c.height = s
    const ctx = c.getContext('2d')!
    const h = ts * 0.13
    const m = s / 2
    const r = rng(2)
    const w = Math.max(1, ts * 0.085)
    stitches(ctx, [[m - h, m + h, m + h, m - h]], { color: C.stitch, w, rand: r, twist: false, shadow: 0.9 })
    stitches(ctx, [[m - h, m - h, m + h, m + h]], { color: C.stitch, w, rand: r, twist: false, shadow: 0.9 })
    return c
  }

  private syncPellets(game: Game) {
    const ctx = this.dots.getContext('2d')!
    const { ts, ox, oy } = this.g
    const stamp = this.pelletStamp
    for (let i = 0; i < pellets.length; i++) {
      const want = game.present[i]
      if (want === this.drawn[i]) continue
      const p = pellets[i]
      const x = ox + p.x * ts
      const y = oy + p.y * ts
      if (want) {
        if (!p.power) ctx.drawImage(stamp, x + (ts - stamp.width) / 2, y + (ts - stamp.height) / 2)
      } else {
        ctx.clearRect(x, y, ts, ts)
      }
      this.drawn[i] = want
    }
  }

  draw(game: Game, alpha: number) {
    this.syncPellets(game)
    const ctx = this.ax
    const { ts, ox, oy, w, h } = this.g
    ctx.clearRect(0, 0, w, h)
    const f = fabricRect(this.g)
    ctx.save()
    ctx.beginPath()
    roundRect(ctx, f.x, f.y, f.w, f.h, f.r)
    ctx.clip()

    const X = (x: number) => ox + (x + 0.5) * ts
    const Y = (y: number) => oy + (y + 0.5) * ts
    const lerp = (a: number, b: number) => (Math.abs(b - a) > 2 ? b : a + (b - a) * alpha)
    const blit = (img: HTMLCanvasElement, x: number, y: number, scale = 1) => {
      if (scale === 1) ctx.drawImage(img, x - img.width / 2, y - img.height / 2)
      else ctx.drawImage(img, x - (img.width * scale) / 2, y - (img.height * scale) / 2, img.width * scale, img.height * scale)
    }
    const ph = game.phase
    const t = game.clock

    // power buttons: they pulse softly while play is on
    const pulse = ph === 'play' || ph === 'eatpause'
    for (let i = 0; i < pellets.length; i++) {
      const p = pellets[i]
      if (!p.power || !game.present[i]) continue
      if (pulse) {
        const k = 0.5 + 0.5 * Math.sin(t * 7)
        ctx.globalAlpha = 0.55 + 0.45 * k
        blit(this.sp.button, X(p.x), Y(p.y), 0.94 + 0.08 * k)
        ctx.globalAlpha = 1
      } else blit(this.sp.button, X(p.x), Y(p.y))
    }

    if (game.bonus) {
      const left = game.bonus.t
      const fade = Math.min(1, left / 0.4)
      ctx.globalAlpha = fade
      blit(this.sp.bonus[game.bonus.kind], X(BONUS_SPOT.x), Y(BONUS_SPOT.y) + Math.sin(t * 3) * ts * 0.05)
      ctx.globalAlpha = 1
    }

    // moths
    const hideMoths = ph === 'clear' || ph === 'over' || (ph === 'dying' && game.phaseT > 0.45)
    if (!hideMoths) {
      const s = game.spec
      for (const m of game.moths) {
        let x = X(lerp(m.px, m.x))
        let y = Y(lerp(m.py, m.y))
        if (m.mode === 'pen') y += Math.sin(m.t * 5 + m.id) * ts * 0.18
        if (m.mode === 'eaten' || m.mode === 'entering') {
          blit(this.sp.eyes[m.dir], x, y)
          continue
        }
        const beat = Math.floor(m.t * 14) % 4
        const frame = beat === 3 ? 1 : beat
        let row: number = m.id
        if (m.fright) {
          const blinking = game.frightT < s.blink && Math.floor(game.frightT * 5) % 2 === 0
          row = blinking ? 5 : 4
          x += Math.sin(m.t * 31) * ts * 0.03
        }
        blit(this.sp.moth[row][frame], x, y)
        blit(m.fright ? this.sp.frightFace : this.sp.eyes[m.dir], x, y)
      }
    }

    // heroes (solo: one; versus: this device's player in red, the rival in moss)
    for (const p of game.players) {
      const hero = p.hero
      const mine = p.id === game.redSeat
      const frames = mine ? this.sp.hero : this.sp.rival
      const col = mine ? C.hero : C.rival
      const hx = X(lerp(hero.px, hero.x))
      const hy = Y(lerp(hero.py, hero.y))
      if (p.out) continue
      if (game.versus && p.dying > 0) {
        this.drawUnravel(ctx, hx, hy, DIE_TIME - p.dying, frames, col)
        continue
      }
      if (ph === 'dying') this.drawUnravel(ctx, hx, hy, game.phaseT, frames, col)
      else if ((ph !== 'eatpause' || game.versus) && ph !== 'over') {
        let mouth = 0
        if (ph === 'play' && hero.moving) {
          const c = (hero.walk * 1.35) % 2
          const tri = c < 1 ? c : 2 - c
          mouth = Math.min(MOUTHS.length - 1, Math.floor(tri * MOUTHS.length))
        } else if (ph === 'play' || ph === 'clear') mouth = 1
        // powered: a soft halo of its own thread colour, quickening as the power runs out
        if (game.powered === p.id) {
          const fast = game.frightT < game.spec.blink
          const k = 0.5 + 0.5 * Math.sin(t * (fast ? 16 : 7))
          const g = ctx.createRadialGradient(hx, hy, ts * 0.5, hx, hy, ts * 1.25)
          g.addColorStop(0, rgba(col, 0.38 * (0.6 + 0.4 * k)))
          g.addColorStop(1, rgba(col, 0))
          ctx.fillStyle = g
          ctx.beginPath()
          ctx.arc(hx, hy, ts * 1.25, 0, Math.PI * 2)
          ctx.fill()
        }
        // respawn safety: the disc flickers
        if (p.safe > 0) ctx.globalAlpha = Math.floor(p.safe * 8) % 2 ? 0.35 : 0.9
        blit(frames[ph === 'title' ? 1 : hero.dir][mouth], hx, hy)
        ctx.globalAlpha = 1
      }
    }

    // points
    for (const p of game.popups) {
      const s = String(p.points)
      const cell = ts * 0.16
      const rise = Math.min(1, p.t / 0.4) * ts * 0.35
      ctx.globalAlpha = Math.min(1, (1.4 - p.t) / 0.3)
      drawStitchNumber(ctx, s, X(p.x) - (textCells(s) * cell) / 2, Y(p.y) - cell * 2.5 - rise, cell, C.popup, p.points)
      ctx.globalAlpha = 1
    }

    if (ph === 'clear') this.drawFinish(ctx, game.phaseT)
    ctx.restore()
  }

  /** Draw all three layers onto another canvas (share image, screenshots). */
  composite(ctx: CanvasRenderingContext2D, x: number, y: number) {
    for (const c of [this.board, this.dots, this.actors]) ctx.drawImage(c, x, y)
  }

  /** Losing a life: the disc spins, shrinks and pulls out into a loose thread. */
  private drawUnravel(ctx: CanvasRenderingContext2D, x: number, y: number, t: number, frames = this.sp.hero, col: RGB = C.hero) {
    const { ts } = this.g
    const spr = frames[UP][0]
    if (t < 0.45) {
      ctx.drawImage(spr, x - spr.width / 2, y - spr.height / 2)
      return
    }
    const k = Math.min(1, (t - 0.45) / 1.15)
    const ease = k * k * (3 - 2 * k)
    // the pulled thread: a widening spiral
    const pts: Pt[] = []
    const turns = 2.2 * ease
    const steps = Math.max(2, Math.floor(60 * ease))
    for (let i = 0; i <= steps; i++) {
      const a = (i / 60) * Math.PI * 2 * 2.2
      const r = ts * (0.15 + (i / 60) * 1.1)
      pts.push([x + Math.cos(a - turns * 2) * r, y + Math.sin(a - turns * 2) * r])
    }
    if (pts.length > 2) {
      ctx.save()
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.globalAlpha = 1 - Math.max(0, (k - 0.85) / 0.15)
      ctx.strokeStyle = ink(0.3)
      ctx.lineWidth = ts * 0.12
      ctx.beginPath()
      pts.forEach(([px, py], i) => (i ? ctx.lineTo(px + ts * 0.04, py + ts * 0.06) : ctx.moveTo(px + ts * 0.04, py + ts * 0.06)))
      ctx.stroke()
      ctx.strokeStyle = rgba(col)
      ctx.lineWidth = ts * 0.1
      ctx.beginPath()
      pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)))
      ctx.stroke()
      ctx.restore()
    }
    const s = 1 - ease
    if (s > 0.02) {
      ctx.save()
      ctx.translate(x, y)
      ctx.rotate(ease * Math.PI * 3)
      ctx.drawImage(spr, (-spr.width * s) / 2, (-spr.height * s) / 2, spr.width * s, spr.height * s)
      ctx.restore()
    }
  }

  /** Level done: a running stitch sews itself round the inside of the hoop. */
  private drawFinish(ctx: CanvasRenderingContext2D, t: number) {
    const { ts } = this.g
    const f = fabricRect(this.g)
    const inset = ts * 0.2
    const x0 = f.x + inset
    const y0 = f.y + inset
    const x1 = f.x + f.w - inset
    const y1 = f.y + f.h - inset
    const r = f.r - inset
    const ring: Pt[] = []
    const corner = (cx: number, cy: number, a0: number) => {
      for (let i = 0; i <= 6; i++) {
        const a = a0 + (Math.PI / 2) * (i / 6)
        ring.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r])
      }
    }
    corner(x0 + r, y0 + r, Math.PI)
    corner(x1 - r, y0 + r, -Math.PI / 2)
    corner(x1 - r, y1 - r, 0)
    corner(x0 + r, y1 - r, Math.PI / 2)
    ring.push(ring[0])
    const k = Math.min(1, t / 1.6)
    const segs = backLine(ring, ts * 0.55, 0.22)
    const n = Math.floor(segs.length * k)
    stitches(ctx, segs.slice(0, n), { color: C.hero, w: ts * 0.12, rand: rng(8), twist: false })
  }
}
