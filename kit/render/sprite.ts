import { PALETTE, type Palette, type Theme } from './palette'
import type { Ctx } from './thread'

/** Wraps a drawing of one thing in a square box so each size is only drawn once. Gives back image URLs. */
export function spriteMaker<K extends string | number>(draw: (ctx: Ctx, what: K, size: number, pal: Palette) => void) {
  const cache = new Map<string, string>()
  return (what: K, theme: Theme, css: number, dpr = Math.min(3, window.devicePixelRatio || 1)): string => {
    const px = Math.max(16, Math.round(css * dpr))
    const key = `${what}|${theme}|${px}`
    let url = cache.get(key)
    if (!url) {
      const c = Object.assign(document.createElement('canvas'), { width: px, height: px })
      draw(c.getContext('2d')!, what, px, PALETTE[theme])
      url = c.toDataURL()
      cache.set(key, url)
      if (cache.size > 80) cache.delete(cache.keys().next().value!)
    }
    return url
  }
}
