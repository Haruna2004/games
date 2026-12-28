import { useEffect, useMemo, useRef, useState } from 'react'
import { haptic, playSound } from '@kit/lib/sound'
import { Chooser } from '@kit/pictures/Chooser'
import { SCENES, type SceneId } from '@kit/pictures/scenes'
import { fitSquare } from '@kit/render/board'
import { drawFrame, drawRimShadow } from '@kit/render/hoop'
import { PALETTE } from '@kit/render/palette'
import type { BoardProps } from '@kit/table/def'
import { TableLayout, type Size } from '@kit/table/TableLayout'
import { useCanvas } from '@kit/table/useCanvas'
import { N, PATTERNS, left, percent, type Action, type View } from '../../shared/game'
import { FULL, drawBlank, drawMark, drawSewn, drawThumb, isDark, toneOf } from '../render/art'
import { flush, sewnOf } from '../shelf'
import './Board.css'

type Props = BoardProps<Action, View>
const MAX = 5
const NUMBERS_AT = 13 // px a square needs before a number is worth reading

export function Board(p: Props) {
  const { view, act, canAct } = p
  if (!view.pic)
    return (
      <TableLayout opponents={p.opponents} over={p.over || p.cover}>
        {() => (
          <Chooser
            disabled={!canAct}
            onPick={(pic) => act({ t: 'pick', pic, sewn: sewnOf(pic) })}
            note={(id) => {
              const n = percent(sewnOf(id))
              return n === 100 ? 'Done' : n || sewnOf(id).includes('1') ? `${n || 1}%` : null
            }}
            thumb={(id) => <Thumb pic={id} />}
          />
        )}
      </TableLayout>
    )
  return <Sewing key={view.pic + p.gameKey} {...p} pic={view.pic} />
}

function Thumb({ pic }: { pic: SceneId }) {
  const ref = useCanvas(160, 160, pic, (ctx) => drawThumb(ctx, pic, sewnOf(pic), 160))
  return <canvas ref={ref} aria-hidden />
}

function Sewing(p: Props & { pic: SceneId }) {
  const { view, pic, act } = p
  const rest = left(view)
  const [picked, setPicked] = useState(0)
  // a thread that's finished gives way to the next one that isn't
  const tone = rest[picked] ? picked : Math.max(0, rest.findIndex((n) => n > 0))
  const cloth = useRef<Hands>({ find() {}, zoom() {} })
  const [near, setNear] = useState(1)
  return (
    <TableLayout
      opponents={p.opponents}
      over={p.over || p.cover}
      dock={
        <div className="sew-dock">
          <div className="sew-tools">
            <button type="button" className="btn dock-btn" onClick={() => (flush(), act({ t: 'shelve' }))}>
              Pictures
            </button>
            <button type="button" className="btn dock-btn" disabled={!!view.result} onClick={() => cloth.current.find()}>
              Find one
            </button>
            <button type="button" className="btn dock-btn sew-zoom" aria-label="Further away" disabled={near <= 1} onClick={() => cloth.current.zoom(1 / 1.7)}>
              −
            </button>
            <button type="button" className="btn dock-btn sew-zoom" aria-label="Closer" disabled={near >= MAX} onClick={() => cloth.current.zoom(1.7)}>
              +
            </button>
          </div>
          <div className="spools" role="radiogroup" aria-label="Threads">
            {PATTERNS[pic].tones.map((name, t) => {
              const c = toneOf(pic, t)
              return (
                <button key={name} type="button" role="radio" aria-checked={t === tone} disabled={!rest[t]} className={`spool${isDark(c) ? ' is-dark' : ''}`} style={{ '--thread': `rgb(${c})` } as React.CSSProperties} onClick={() => setPicked(t)} aria-label={`Thread ${t + 1}, ${name}, ${rest[t]} left`}>
                  <b>{rest[t] ? t + 1 : '✓'}</b>
                </button>
              )
            })}
          </div>
        </div>
      }
    >
      {(size) => <Cloth {...p} size={size} tone={tone} setTone={setPicked} hands={cloth} onNear={setNear} />}
    </TableLayout>
  )
}

/** What the buttons below the cloth can ask of it. */
interface Hands {
  find(): void
  zoom(by: number): void
}
interface Cam {
  k: number // 1 = the whole picture
  x: number
  y: number
}

function Cloth({ view, pic, theme, canAct, act, size, tone, setTone, hands, onNear }: Props & { pic: SceneId; size: Size; tone: number; setTone: (t: number) => void; hands: React.RefObject<Hands>; onNear: (k: number) => void }) {
  const l = useMemo(() => fitSquare(size.w, size.h, 600), [size])
  const S = l.size
  const frame = useCanvas(l.width, l.height, theme, (ctx) => {
    drawRimShadow(ctx, l, PALETTE[theme])
    drawFrame(ctx, l, PALETTE[theme])
  })
  const [cam, setCam] = useState<Cam>({ k: 1, x: 0, y: 0 })
  const clamp = (c: Cam): Cam => {
    const k = Math.min(MAX, Math.max(1, c.k))
    return { k, x: Math.min(0, Math.max(S - S * k, c.x)), y: Math.min(0, Math.max(S - S * k, c.y)) }
  }
  const zoom = (by: number, px = S / 2, py = S / 2) =>
    setCam((c) => {
      const k = Math.min(MAX, Math.max(1, c.k * by))
      return clamp({ k, x: px - ((px - c.x) * k) / c.k, y: py - ((py - c.y) * k) / c.k })
    })
  useEffect(() => onNear(cam.k), [cam.k])
  const numbers = (S * cam.k) / N >= NUMBERS_AT

  // --- the picture: cloth and stitches on one canvas, the marks on another
  const art = useRef<HTMLCanvasElement>(null)
  const marks = useRef<HTMLCanvasElement>(null)
  const drawn = useRef({ theme: '', sewn: '' })
  const { cells } = PATTERNS[pic]
  useEffect(() => {
    const ctx = art.current!.getContext('2d')!
    const old = drawn.current
    const all = old.theme !== theme
    for (let i = 0; i < cells.length; i++) {
      if (!all && old.sewn[i] === view.sewn[i]) continue
      if (view.sewn[i] === '1') drawSewn(ctx, pic, i, theme)
      else drawBlank(ctx, pic, i, theme)
    }
    drawn.current = { theme, sewn: view.sewn }
  }, [view.sewn, theme])
  const marked = useRef({ key: '', sewn: '' })
  useEffect(() => {
    const ctx = marks.current!.getContext('2d')!
    const key = `${tone}|${numbers}|${theme}`
    const old = marked.current
    const s = FULL / N
    if (old.key !== key) {
      ctx.clearRect(0, 0, FULL, FULL)
      for (let i = 0; i < cells.length; i++) if (view.sewn[i] === '0') drawMark(ctx, pic, i, tone, numbers, theme)
    } else for (let i = 0; i < cells.length; i++) if (view.sewn[i] !== old.sewn[i]) ctx.clearRect((i % N) * s, Math.floor(i / N) * s, s, s)
    marked.current = { key, sewn: view.sewn }
  }, [view.sewn, tone, numbers, theme])
  useEffect(() => void (view.result && setCam({ k: 1, x: 0, y: 0 })), [view.result])

  // --- hands: one finger sews, two move the cloth
  const live = useRef({ cam, tone, view, canAct })
  live.current = { cam, tone, view, canAct }
  const fingers = useRef(new Map<number, { x: number; y: number }>())
  const mode = useRef<{ kind: 'sew' | 'move' | 'off'; moved: boolean; done: Set<number> }>({ kind: 'off', moved: false, done: new Set() })
  const spot = (e: React.PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }
  const sew = (a: { x: number; y: number }, b: { x: number; y: number }) => {
    const { cam: c, tone: t, view: v, canAct: can } = live.current
    if (!can) return false
    const cell = (S * c.k) / N
    const reach = Math.max(0.55, 12 / cell) // in squares: a finger is a finger, however small they look
    const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / (cell * 0.5)))
    const hit = new Set<number>()
    for (let i = 0; i <= steps; i++) {
      const [cx, cy] = [(a.x + ((b.x - a.x) * i) / steps - c.x) / cell, (a.y + ((b.y - a.y) * i) / steps - c.y) / cell]
      for (let row = Math.max(0, Math.floor(cy - reach)); row <= Math.min(N - 1, cy + reach); row++)
        for (let col = Math.max(0, Math.floor(cx - reach)); col <= Math.min(N - 1, cx + reach); col++) {
          const q = row * N + col
          if (cells[q] === t && v.sewn[q] === '0' && !mode.current.done.has(q) && Math.hypot(col + 0.5 - cx, row + 0.5 - cy) <= reach) hit.add(q)
        }
    }
    if (!hit.size) return false
    hit.forEach((q) => mode.current.done.add(q))
    act({ t: 'sew', cells: [...hit] })
    return true
  }
  const down = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button > 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    fingers.current.set(e.pointerId, spot(e))
    mode.current = fingers.current.size === 1 ? { kind: 'sew', moved: false, done: new Set() } : { ...mode.current, kind: 'move' }
  }
  const move = (e: React.PointerEvent<HTMLDivElement>) => {
    const was = fingers.current.get(e.pointerId)
    if (!was) return
    const now = spot(e)
    if (mode.current.kind === 'sew') {
      if (!mode.current.moved && Math.hypot(now.x - was.x, now.y - was.y) < 5) return
      mode.current.moved = true
      sew(was, now)
    } else if (mode.current.kind === 'move' && fingers.current.size === 2) {
      const other = [...fingers.current].find(([id]) => id !== e.pointerId)![1]
      const by = Math.hypot(now.x - other.x, now.y - other.y) / Math.max(20, Math.hypot(was.x - other.x, was.y - other.y))
      const [mx, my] = [(was.x + other.x) / 2, (was.y + other.y) / 2]
      const [nx, ny] = [(now.x + other.x) / 2, (now.y + other.y) / 2]
      setCam((c) => {
        const k = Math.min(MAX, Math.max(1, c.k * by))
        return clamp({ k, x: nx - ((mx - c.x) * k) / c.k, y: ny - ((my - c.y) * k) / c.k })
      })
    }
    fingers.current.set(e.pointerId, now)
  }
  const up = (e: React.PointerEvent<HTMLDivElement>) => {
    const at = fingers.current.get(e.pointerId)
    fingers.current.delete(e.pointerId)
    const { kind, moved } = mode.current
    if (at && e.type === 'pointerup' && kind === 'sew' && !moved && !sew(at, at)) {
      // a tap on another number picks up that thread
      const { cam: c, view: v } = live.current
      const cell = (S * c.k) / N
      const q = Math.floor((at.y - c.y) / cell) * N + Math.floor((at.x - c.x) / cell)
      if (v.sewn[q] === '0') (setTone(cells[q]), playSound('tap', { volume: 0.4 }))
    }
    if (!fingers.current.size) mode.current = { ...mode.current, kind: 'off' }
  }
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = box.current!
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      const r = el.getBoundingClientRect()
      if (e.ctrlKey || !e.shiftKey) zoom(Math.exp(-e.deltaY * 0.0022), e.clientX - r.left, e.clientY - r.top)
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [S])
  hands.current = { zoom: (by) => zoom(by), find: () => {
    const q = cells.findIndex((c, i) => c === tone && view.sewn[i] === '0')
    if (q < 0) return
    const k = Math.max(2.6, cam.k)
    const at = (v: number) => S / 2 - ((v + 0.5) / N) * S * k
    setCam(clamp({ k, x: at(q % N), y: at(Math.floor(q / N)) }))
    haptic(8)
  } }

  return (
    <div className="board" style={{ width: l.width, height: l.height }}>
      <div ref={box} className="sew" style={{ left: l.x, top: l.y, width: S, height: S }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} role="img" aria-label={`${SCENES[pic].name}, ${percent(view.sewn)}% sewn`}>
        <div className="sew-cam" style={{ width: S, height: S, transform: `translate(${cam.x}px, ${cam.y}px) scale(${cam.k})` }}>
          <canvas ref={art} width={FULL} height={FULL} />
          <canvas ref={marks} width={FULL} height={FULL} />
        </div>
      </div>
      <canvas ref={frame} className="sew-frame" aria-hidden />
    </div>
  )
}
