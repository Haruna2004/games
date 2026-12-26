import { useEffect, useRef } from 'react'
import type { Ctx } from '../render/thread'

/** Draws once per `key`, at the screen's own resolution. */
export function useCanvas(w: number, h: number, key: string, draw: (ctx: Ctx) => void) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current!
    const dpr = Math.min(3, window.devicePixelRatio || 1)
    c.width = Math.round(w * dpr)
    c.height = Math.round(h * dpr)
    const ctx = c.getContext('2d')
    if (!ctx) return
    ctx.scale(c.width / w, c.height / h)
    draw(ctx)
  }, [w, h, key])
  return ref
}
