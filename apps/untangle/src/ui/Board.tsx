import { useEffect, useMemo, useRef, useState } from 'react'
import { haptic, playSound } from '@kit/lib/sound'
import { drawSquareBoard, fitSquare } from '@kit/render/board'
import { getPieceSprite } from '@kit/render/buttons'
import { PALETTE } from '@kit/render/palette'
import type { BoardProps } from '@kit/table/def'
import { TableLayout, type Size } from '@kit/table/TableLayout'
import { useCanvas } from '@kit/table/useCanvas'
import { tangled, type Action, type Pin, type View } from '../../shared/game'
import { drawThreads } from '../render/art'
import './Board.css'

type Props = BoardProps<Action, View>

export function Board(p: Props) {
  return (
    <TableLayout opponents={p.opponents} over={p.over || p.cover}>
      {(size) => <Cloth key={p.gameKey} {...p} size={size} />}
    </TableLayout>
  )
}

function Cloth({ view, theme, canAct, act, size }: Props & { size: Size }) {
  const l = useMemo(() => fitSquare(size.w, size.h, 600), [size])
  const S = l.size
  const pal = PALETTE[theme]
  const frame = useCanvas(l.width, l.height, theme, (ctx) => drawSquareBoard(ctx, l, pal, theme, () => {}))
  const [drag, setDrag] = useState<{ i: number; x: number; y: number } | null>(null)
  const pins = useMemo(() => (drag ? view.pins.map((q, i): Pin => (i === drag.i ? [drag.x, drag.y] : q)) : view.pins), [view.pins, drag])
  const bad = useMemo(() => tangled(pins, view.threads), [pins, view.threads])
  const yarn = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = yarn.current!
    const dpr = Math.min(2.5, window.devicePixelRatio || 1)
    const px = Math.round(S * dpr)
    if (c.width !== px) c.width = c.height = px
    const ctx = c.getContext('2d')!
    ctx.setTransform(px / S, 0, 0, px / S, 0, 0)
    ctx.clearRect(0, 0, S, S)
    drawThreads(ctx, pins, view.threads, bad, S, pal, drag?.i ?? null)
  }, [pins, bad, S, theme, drag?.i])
  // a little tick as each thread comes free
  const caught = bad.filter(Boolean).length
  const last = useRef(caught)
  useEffect(() => {
    if (drag && caught < last.current) (playSound('tick', { rate: 1.15, volume: 0.6 }), haptic(7))
    last.current = caught
  }, [caught])

  const d = Math.max(30, Math.min(48, S * (view.pins.length > 14 ? 0.088 : 0.112)))
  const box = useRef<HTMLDivElement>(null)
  const grab = useRef<{ id: number; i: number; ox: number; oy: number } | null>(null)
  const at = (e: React.PointerEvent) => {
    const r = box.current!.getBoundingClientRect()
    return [(e.clientX - r.left) / S, (e.clientY - r.top) / S]
  }
  const down = (e: React.PointerEvent) => {
    if (!canAct || grab.current || e.button > 0) return
    // the nearest button, so small ones are easy to catch
    const [x, y] = at(e)
    const near = view.pins.map((q, i) => ({ i, far: Math.hypot(q[0] - x, q[1] - y) })).sort((a, b) => a.far - b.far)[0]
    if (near.far * S > Math.max(30, d * 0.8)) return
    e.currentTarget.setPointerCapture(e.pointerId)
    grab.current = { id: e.pointerId, i: near.i, ox: view.pins[near.i][0] - x, oy: view.pins[near.i][1] - y }
    setDrag({ i: near.i, x: view.pins[near.i][0], y: view.pins[near.i][1] })
    playSound('tick', { volume: 0.4 })
    haptic(8)
  }
  const spot = (e: React.PointerEvent) => {
    const [x, y] = at(e)
    const keep = (v: number) => Math.min(0.95, Math.max(0.05, v))
    return { i: grab.current!.i, x: keep(x + grab.current!.ox), y: keep(y + grab.current!.oy) }
  }
  const move = (e: React.PointerEvent) => grab.current?.id === e.pointerId && setDrag(spot(e))
  const up = (e: React.PointerEvent) => {
    if (grab.current?.id !== e.pointerId) return
    const to = spot(e)
    const from = view.pins[to.i]
    grab.current = null
    setDrag(null)
    if (e.type === 'pointerup' && Math.hypot(from[0] - to.x, from[1] - to.y) > 0.004) act({ t: 'move', ...to })
  }
  const dpr = Math.min(3, window.devicePixelRatio || 1)
  return (
    <div className="board" style={{ width: l.width, height: l.height }}>
      <canvas ref={frame} aria-hidden />
      <div ref={box} className="knots" style={{ left: l.x, top: l.y, width: S, height: S }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <canvas ref={yarn} aria-label={`${caught} of ${view.threads.length} threads tangled`} role="img" />
        {pins.map(([x, y], i) => (
          <img key={i} className={`knot${drag?.i === i ? ' is-up' : ''}`} data-pin={i} src={getPieceSprite(i % 2 ? 3 : 1, theme, Math.round(d), dpr)} width={d} height={d} style={{ transform: `translate(${x * S - d / 2}px, ${y * S - d / 2}px)` }} alt="" draggable={false} />
        ))}
      </div>
    </div>
  )
}
