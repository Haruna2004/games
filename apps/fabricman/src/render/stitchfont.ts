// Numbers in cross stitch: a 3x5 grid per digit, every filled cell is one little X.
import type { RGB } from './palette'
import { rng, stitches, type Ctx, type Seg } from './stitch'

const GLYPHS: Record<string, string> = {
  '0': '111101101101111',
  '1': '010110010010111',
  '2': '111001111100111',
  '3': '111001011001111',
  '4': '101101111001001',
  '5': '111100111001111',
  '6': '111100111101111',
  '7': '111001010010010',
  '8': '111101111101111',
  '9': '111101111001111',
}

/** Width in cells of a string (3 per glyph + 1 gap). */
export const textCells = (s: string) => s.length * 4 - 1

/** Draw digits with each cell `cell` px wide. (x, y) is the top-left. */
export function drawStitchNumber(ctx: Ctx, s: string, x: number, y: number, cell: number, color: RGB, seed = 1) {
  const under: Seg[] = []
  const over: Seg[] = []
  const p = cell * 0.16
  const r = rng(seed)
  for (let i = 0; i < s.length; i++) {
    const g = GLYPHS[s[i]]
    if (!g) continue
    for (let k = 0; k < 15; k++) {
      if (g[k] !== '1') continue
      const cx = x + (i * 4 + (k % 3)) * cell
      const cy = y + Math.floor(k / 3) * cell
      const j = () => (r() - 0.5) * cell * 0.06
      under.push([cx + p + j(), cy + cell - p + j(), cx + cell - p + j(), cy + p + j()])
      over.push([cx + p + j(), cy + p + j(), cx + cell - p + j(), cy + cell - p + j()])
    }
  }
  const w = Math.max(0.9, cell * 0.3)
  stitches(ctx, under, { color, w, rand: r, twist: false, shadow: 0.7, sheen: 0.6 })
  stitches(ctx, over, { color, w, rand: r, twist: false, shadow: 0.7, sheen: 0.9 })
}
