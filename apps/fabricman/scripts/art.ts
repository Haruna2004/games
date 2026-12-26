// Draws icons and the share image with the game's own renderer. Used by gen-assets.ts.
import '../src/styles.css'
import { Game } from '../src/game/game'
import { C } from '../src/render/palette'
import { Renderer } from '../src/render/renderer'
import { drawHero, makeSprites } from '../src/render/sprites'
import { backLine, rgba, rng, stitches, type Ctx } from '../src/render/stitch'

const linen = new Image()
linen.src = '/linen.webp'

function cloth(ctx: Ctx, w: number, h: number, scale: number) {
  ctx.fillStyle = '#e8e5da'
  ctx.fillRect(0, 0, w, h)
  const p = ctx.createPattern(linen, 'repeat')!
  p.setTransform(new DOMMatrix().scale(scale))
  ctx.fillStyle = p
  ctx.fillRect(0, 0, w, h)
  const g = ctx.createRadialGradient(w * 0.42, h * 0.38, 0, w / 2, h / 2, Math.max(w, h) * 0.75)
  g.addColorStop(0, 'rgba(255,252,244,0.18)')
  g.addColorStop(1, 'rgba(70,50,28,0.16)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, w, h)
}

function pelletX(ctx: Ctx, x: number, y: number, s: number) {
  const r = rng(Math.round(x))
  const w = s * 0.32
  stitches(ctx, [[x - s, y + s, x + s, y - s]], { color: C.stitch, w, rand: r, twist: false })
  stitches(ctx, [[x - s, y - s, x + s, y + s]], { color: C.stitch, w, rand: r, twist: false })
}

function icon(ctx: Ctx, size: number, inner: number) {
  cloth(ctx, size, size, size / 300)
  const ts = (size * inner) / 1.75
  const hs = ts * 1.8
  const hero = document.createElement('canvas')
  hero.width = hero.height = Math.ceil(hs)
  drawHero(hero.getContext('2d')!, ts, 3, 0.62, hs)
  const cx = size * (0.5 - inner * 0.14)
  const cy = size * 0.5
  ctx.drawImage(hero, cx - hs / 2, cy - hs / 2)
  pelletX(ctx, cx + ts * 1.05, cy, ts * 0.1)
  pelletX(ctx, cx + ts * 1.42, cy, ts * 0.1)
}

async function art(kind: string, w: number, h: number): Promise<string> {
  await linen.decode()
  await Promise.all([
    document.fonts.load('700 64px Lora'),
    document.fonts.load('600 22px "Inter Variable"'),
    document.fonts.load('400 26px "Inter Variable"'),
  ])
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')!
  if (kind === 'sheet') {
    // every sprite on one sheet, for checking the art
    cloth(ctx, w, h, 1)
    const sp = makeSprites(48)
    let x = 10
    let y = 10
    const put = (img: HTMLCanvasElement) => {
      if (x + img.width > w) {
        x = 10
        y += 130
      }
      ctx.drawImage(img, x, y)
      x += img.width + 8
    }
    sp.hero.forEach((row) => row.forEach(put))
    x = w
    sp.moth.forEach((row) => row.forEach(put))
    x = w
    sp.eyes.forEach(put)
    put(sp.frightFace)
    put(sp.button)
    Object.values(sp.bonus).forEach(put)
  } else if (kind === 'icon') icon(ctx, w, 0.62)
  else if (kind === 'maskable') icon(ctx, w, 0.46)
  else {
    cloth(ctx, w, h, 0.9)
    // the game itself, mid-run, on the right
    const g = new Game()
    g.seed(rng(4))
    g.start()
    const plan: [number, 0 | 1 | 2 | 3][] = [[0, 1], [70, 0], [130, 3], [190, 0], [260, 1]]
    for (let i = 0; i < 60 * 9.2; i++) {
      for (const [at, d] of plan) if (i === 60 * 3.7 + at) g.steer(d)
      g.tick()
      g.drain()
    }
    const r = new Renderer()
    document.body.append(r.el)
    r.fit(500, 560)
    r.draw(g, 1)
    r.composite(ctx, w - 560, (h - 560) / 2 + 4)
    // words on the left
    ctx.fillStyle = rgba(C.hero)
    ctx.font = '600 22px "Inter Variable", sans-serif'
    ctx.letterSpacing = '5px'
    ctx.fillText('FABRICMAN', 80, 214)
    ctx.letterSpacing = '0px'
    ctx.fillStyle = '#2a2723'
    ctx.font = '700 62px Lora, serif'
    ctx.fillText('Eat the stitches.', 76, 296)
    ctx.fillText('Mind the moths.', 76, 368)
    const rule = backLine([[80, 416], [380, 416]], 26, 0.2)
    stitches(ctx, rule, { color: C.hero, w: 6, rand: rng(3), twist: false })
    ctx.fillStyle = '#4d4842'
    ctx.font = '400 26px "Inter Variable", sans-serif'
    ctx.fillText('A maze chase sewn onto linen.', 80, 474)
  }
  return c.toDataURL('image/png')
}

Object.assign(window, { art, artReady: true })
