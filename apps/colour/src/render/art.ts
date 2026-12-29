import { SCENES, type RGB3, type SceneId } from '@kit/pictures/scenes'
import { PALETTE, type Theme } from '@kit/render/palette'
import { css, drawStitches, mix, rng, type Ctx } from '@kit/render/thread'
import { N, PATTERNS } from '../../shared/game'

export const CELL = 34 // drawn at this size, whatever the screen shows
export const FULL = CELL * N

export const toneOf = (pic: SceneId, t: number): RGB3 => SCENES[pic].colours[PATTERNS[pic].tones[t]]
export const isDark = ([r, g, b]: RGB3) => r * 0.3 + g * 0.6 + b * 0.1 < 140

const cache = new Map<string, HTMLCanvasElement>()
/** One cross-stitch. Four of each, so a field of them doesn't look printed. */
export function cross(color: RGB3, theme: Theme, kind: number): HTMLCanvasElement {
  const key = `${color}|${theme}|${kind}`
  let c = cache.get(key)
  if (!c) {
    c = Object.assign(document.createElement('canvas'), { width: CELL, height: CELL })
    const ctx = c.getContext('2d')!
    const pal = PALETTE[theme]
    if (pal.stuff) {
      // a peg pushed into its place
      pal.stuff.tile(ctx, 0, 0, CELL, CELL, color, pal, rng(kind * 31 + 7), 1)
      if (pal.look !== 'paper' && pal.look !== 'wood') pal.stuff.solid(ctx, CELL, CELL, (g) => (g.beginPath(), g.arc(CELL / 2, CELL / 2, CELL * 0.31, 0, 7), g.fill()), mix(color, pal.lightMix, 0.08), pal)
      cache.set(key, c)
      return c
    }
    ctx.fillStyle = css(mix(color, pal.shadeMix, 0.2))
    ctx.fillRect(0, 0, CELL, CELL)
    const rand = rng(kind * 31 + 7)
    const j = () => (rand() - 0.5) * CELL * 0.07
    const [a, b] = [CELL * 0.13, CELL * 0.87]
    drawStitches(ctx, [[a + j(), b + j(), b + j(), a + j()], [a + j(), a + j(), b + j(), b + j()]], { color, width: CELL * 0.4, pal, rand, tone: 0.1, holes: false, shadow: 0.55, light: 0.8 })
    cache.set(key, c)
  }
  return c
}

/** Even-weave cloth with every square faintly in its own colour. */
export function drawBlank(ctx: Ctx, pic: SceneId, i: number, theme: Theme) {
  const pal = PALETTE[theme]
  const [x, y] = [(i % N) * CELL, Math.floor(i / N) * CELL]
  const cloth: RGB3 = !PALETTE[theme].dark ? [246, 240, 226] : [92, 76, 62]
  ctx.fillStyle = css(mix(cloth, toneOf(pic, PATTERNS[pic].cells[i]), 0.17))
  ctx.fillRect(x, y, CELL, CELL)
  ctx.strokeStyle = css(pal.shadeMix, 0.13)
  ctx.lineWidth = 1
  ctx.strokeRect(x + 0.5, y + 0.5, CELL - 1, CELL - 1)
  ctx.fillStyle = css(pal.shadeMix, 0.3)
  ctx.beginPath()
  ctx.arc(x, y, 2.6, 0, 7)
  ctx.fill()
}
export const drawSewn = (ctx: Ctx, pic: SceneId, i: number, theme: Theme) =>
  ctx.drawImage(cross(toneOf(pic, PATTERNS[pic].cells[i]), theme, (i * 7 + Math.floor(i / N) * 3) % 4), (i % N) * CELL, Math.floor(i / N) * CELL)

/** The chosen thread's squares stand out; the numbers come in when there's room to read them. */
export function drawMark(ctx: Ctx, pic: SceneId, i: number, tone: number, numbers: boolean, theme: Theme) {
  const t = PATTERNS[pic].cells[i]
  const [x, y] = [(i % N) * CELL, Math.floor(i / N) * CELL]
  const on = t === tone
  if (on) {
    const c = toneOf(pic, t)
    ctx.fillStyle = css(!PALETTE[theme].dark ? mix(c, [255, 255, 255], 0.25) : c, 0.62)
    ctx.fillRect(x + 1, y + 1, CELL - 2, CELL - 2)
    ctx.strokeStyle = isDark(c) ? 'rgba(255,250,240,.75)' : 'rgba(60,40,24,.65)'
    ctx.lineWidth = 3
    ctx.setLineDash([7, 5])
    ctx.strokeRect(x + 3.5, y + 3.5, CELL - 7, CELL - 7)
    ctx.setLineDash([])
  }
  if (!numbers) return
  ctx.font = `600 ${CELL * 0.46}px 'Inter Variable', sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = on ? (isDark(toneOf(pic, t)) ? '#fffaf0' : '#33241a') : !PALETTE[theme].dark ? 'rgba(70,52,36,.6)' : 'rgba(245,232,212,.62)'
  ctx.fillText(String(t + 1), x + CELL / 2, y + CELL * 0.53)
}

/** A small one for choosing: what's sewn in colour, the rest a pale ghost. */
export function drawThumb(ctx: Ctx, pic: SceneId, sewn: string, size: number) {
  const s = size / N
  const { cells } = PATTERNS[pic]
  cells.forEach((t, i) => {
    const c = toneOf(pic, t)
    ctx.fillStyle = css(sewn[i] === '1' ? c : mix(c, [240, 232, 216], 0.68))
    ctx.fillRect((i % N) * s, Math.floor(i / N) * s, s + 0.5, s + 0.5)
  })
  ctx.strokeStyle = 'rgba(70,50,30,.13)'
  ctx.lineWidth = 0.6
  ctx.beginPath()
  for (let i = 1; i < N; i++) ctx.moveTo(i * s, 0), ctx.lineTo(i * s, size), ctx.moveTo(0, i * s), ctx.lineTo(size, i * s)
  ctx.stroke()
}
