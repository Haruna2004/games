// Render the Open Graph share image (1200x630) to public/og-image.png.
// Run: bun scripts/gen-og.ts [out.png]
import { createCanvas, GlobalFonts, loadImage } from '@napi-rs/canvas'
import sharp from 'sharp'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { PALETTE } from '../src/render/palette'
import { CARD_RATIO, drawCardBack, drawCardFace, setCanvasMaker } from '../src/render/cards'
import { drawTable, hoopLayout, rectStitches } from '../src/render/hoop'
import { drawStitches, rng, type Ctx, type Stitch } from '../src/render/thread'
import { DECK } from '../shared/game'

const root = join(import.meta.dir, '..')
const out = process.argv[2] ?? join(root, 'public/og-image.png')
const fonts = join(root, 'node_modules/@fontsource/lora/files')
GlobalFonts.registerFromPath(join(fonts, 'lora-latin-700-normal.woff2'), 'Lora')
GlobalFonts.registerFromPath(join(fonts, 'lora-latin-500-italic.woff2'), 'Lora Italic')

const W = 1200
const H = 630
const S = 2 // render at 2x, downscale for crisp threads
const pal = PALETTE.light
const INK = '#2a2723'
const INK2 = '#5a534b'

const canvas = createCanvas(W * S, H * S)
const ctx = canvas.getContext('2d') as unknown as Ctx
// weave softened a touch: full detail is noise at thumbnail size and bloats the PNG
const linen = await loadImage(
  await sharp(join(root, 'public/textures/linen-light.webp')).blur(0.6).linear(0.8, 232 * 0.2).png().toBuffer(),
)
ctx.fillStyle = ctx.createPattern(linen as unknown as CanvasImageSource, 'repeat')!
ctx.fillRect(0, 0, W * S, H * S)
ctx.scale(S, S)

// --- stitched hem around the whole card
drawStitches(ctx, rectStitches({ x: 22, y: 22, w: W - 44, h: H - 44, r: 28 }, 17, 0.62), {
  color: pal.ring, width: 2.6, pal, rand: rng(3), tone: 0.08, shadow: 0.8, light: 0.7,
})

// --- the hoop, tilted, with a hand of cards fanned across it
setCanvasMaker((w, h) => createCanvas(Math.round(w), Math.round(h)) as unknown as HTMLCanvasElement)
const card = (id: number | null, x: number, y: number, w: number, deg: number) => {
  const c = createCanvas(w * S, w * S * CARD_RATIO)
  const k = c.getContext('2d') as unknown as Ctx
  if (id === null) drawCardBack(k, w * S, pal)
  else drawCardFace(k, id, w * S, pal)
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate((deg * Math.PI) / 180)
  ctx.shadowColor = 'rgba(50,32,14,.35)'
  ctx.shadowBlur = 22
  ctx.shadowOffsetY = 8
  ctx.drawImage(c as unknown as CanvasImageSource, -w / 2, (-w * CARD_RATIO) / 2, w, w * CARD_RATIO)
  ctx.restore()
}
const find = (shape: string, n: number) => DECK.find((c) => c.shape === shape && c.n === n)!.id
ctx.save()
ctx.translate(850, 322)
ctx.rotate((4 * Math.PI) / 180)
drawTable(ctx, hoopLayout(-300, -275, 600, 540, 64), [], pal)
ctx.restore()
card(null, 675, 345, 176, -24)
card(find('star', 7), 765, 312, 176, -12)
card(find('triangle', 14), 858, 302, 176, 0)
card(find('cross', 11), 950, 314, 176, 12)
card(find('circle', 8), 1036, 350, 176, 24)

// --- title block
const TX = 84
ctx.fillStyle = INK
ctx.textBaseline = 'alphabetic'
ctx.font = '700 132px Lora'
ctx.font = '700 170px Lora'
ctx.fillText('Whot', TX - 6, 330)

// red running stitch under the title
const under: Stitch[] = []
for (let i = 0; i < 9; i++) {
  const x = TX + 6 + i * 34
  under.push([x, 422 + Math.sin(i * 0.9) * 1.5, x + 22, 422 + Math.sin(i * 0.9 + 0.6) * 1.5])
}
drawStitches(ctx, under, { color: pal.card, width: 6, pal, rand: rng(9), tone: 0.06 })

ctx.fillStyle = INK2
ctx.font = '34px "Lora Italic"'
ctx.fillText('The classic, embroidered.', TX, 490)

const png = canvas.toBuffer('image/png')
const final = await sharp(png)
  .resize(W, H, { kernel: 'lanczos3' })
  .png({ palette: true, quality: 60, effort: 10 }) // keeps it under ~300 KB for WhatsApp
  .toBuffer()
writeFileSync(out, final)
console.log(out, `${(final.length / 1024).toFixed(0)} KB`)

// small preview to judge thumbnail legibility
const small = process.env.SMALL
if (small) writeFileSync(small, await sharp(final).resize(400, 210).png().toBuffer())
