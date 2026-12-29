// A look is what the games are made of. Fabric is the real one; the rest live in the experimental build only
// (vite.config.ts points '@look' at ./index there, and at ./none everywhere else).
import type { Frame } from '../render/hoop'
import type { Ctx, RGB, Stitch, ThreadOpts } from '../render/thread'
import type { Palette } from '../render/palette'

export type LookId = 'wood' | 'plastic' | 'paper' | 'metal' | 'water'
export type Look = 'fabric' | LookId

/** How a material draws the things the games are built from. Lengths are in the canvas's own units. */
export interface Stuff {
  /** Seams, outlines, cords. */
  line(ctx: Ctx, stitches: readonly Stitch[], o: ThreadOpts): void
  /** Whatever `paint` draws, cut from the material. */
  solid(ctx: Ctx, w: number, h: number, paint: (c: Ctx) => void, color: RGB, pal: Palette): void
  /** A card or sheet. */
  slab(ctx: Ctx, w: number, h: number, color: RGB, pal: Palette, r: number): void
  /** One square of a board. */
  tile(ctx: Ctx, x: number, y: number, w: number, h: number, color: RGB, pal: Palette, rand: () => number, alpha: number): void
  /** A player's piece. */
  piece(ctx: Ctx, cx: number, cy: number, R: number, color: RGB, pal: Palette, tone: number): void
  /** The frame round a board. */
  frame(ctx: Ctx, l: Frame, pal: Palette): void
}
