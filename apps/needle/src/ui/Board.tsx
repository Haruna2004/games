import { useEffect, useMemo, useRef } from 'react'
import { drawSquareBoard, fitSquare } from '@kit/render/board'
import { PALETTE } from '@kit/render/palette'
import type { Theme } from '@kit/lib/theme'
import type { BoardProps } from '@kit/table/def'
import { TableLayout, type Size } from '@kit/table/TableLayout'
import { useCanvas } from '@kit/table/useCanvas'
import { axisOf, seatOf, type Action, type Axis, type View } from '../../shared/game'
import { HOLES, PATTERN_IDS, nameOfPattern, type PatternId, type Pt } from '../../shared/patterns'
import { drawNeedle, drawPattern, drawSewn } from '../render/art'
import { prefs } from '../prefs'
import '@kit/pictures/Chooser.css'
import './Board.css'

type Props = BoardProps<Action, View>
const SEND_MS = 45
const KEY_SPEED = 380 // a second

/** Where each hand is right now, ahead of what the room knows. */
interface Hands {
  at: Pt
  busy: [boolean, boolean]
}

export function Board(p: Props) {
  const { view, canAct, act, me } = p
  if (!view.pattern)
    return (
      <TableLayout opponents={p.opponents} over={p.over || p.cover}>
        {() => (
          <div className="chooser">
            <div className="chooser-grid">
              {PATTERN_IDS.map((id) => {
                const best = prefs.get().best[id]
                return (
                  <button key={id} type="button" className="chooser-pic" disabled={!canAct} data-pattern={id} onClick={() => act({ t: 'pick', pattern: id }, me ?? 0)}>
                    <Thumb id={id} theme={p.theme} sewn={best !== undefined} />
                    <span>{nameOfPattern(id)}</span>
                    {best !== undefined && <small>{best ? `${best} ${best === 1 ? 'slip' : 'slips'}` : 'Perfect'}</small>}
                  </button>
                )
              })}
            </div>
          </div>
        )}
      </TableLayout>
    )
  return <Sewing key={p.gameKey + view.pattern} {...p} pattern={view.pattern} />
}

function Thumb({ id, theme, sewn }: { id: PatternId; theme: Theme; sewn: boolean }) {
  const ref = useCanvas(150, 150, `${id}${theme}${sewn}`, (ctx) => {
    drawPattern(ctx, id, 150, PALETTE[theme], theme, false)
    if (sewn) drawSewn(ctx, id, HOLES[id].slice(1).map(() => null), 150, PALETTE[theme], 0.034)
  })
  return <canvas ref={ref} aria-hidden />
}

function Sewing(p: Props & { pattern: PatternId }) {
  const { view, me, canAct, act, nameOf } = p
  const hands = useRef<Hands>({ at: view.at, busy: [false, false] })
  const mine: Axis[] = me === null ? [0, 1] : [axisOf(view, me)]
  // the other hand, and my own when it's resting, follow the room
  for (const axis of [0, 1] as const) if (!mine.includes(axis) || !hands.current.busy[axis]) hands.current.at[axis] === view.at[axis] || (hands.current.at = axis ? [hands.current.at[0], view.at[1]] : [view.at[0], hands.current.at[1]])

  const latest = useRef({ act, canAct, view })
  latest.current = { act, canAct, view }
  const waiting = useRef<Partial<Record<Axis, ReturnType<typeof setTimeout>>>>({})
  const push = (axis: Axis, by: number) => {
    if (!latest.current.canAct) return
    const h = hands.current
    const v = Math.min(980, Math.max(20, h.at[axis] + by))
    h.at = axis ? [h.at[0], v] : [v, h.at[1]]
    h.busy[axis] = true
    waiting.current[axis] ??= setTimeout(() => {
      waiting.current[axis] = undefined
      const now = latest.current
      if (now.canAct) now.act({ t: 'move', v: Math.round(hands.current.at[axis]) }, me ?? seatOf(now.view, axis))
    }, SEND_MS)
  }
  const rest = (axis: Axis) => {
    // the last word is still on its way: let go once it's there
    setTimeout(() => (hands.current.busy[axis] = false), SEND_MS * 2)
  }

  // arrow keys, or WASD
  const own = useRef(mine)
  own.current = mine
  useEffect(() => {
    const KEYS: Record<string, [Axis, number]> = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [1, -1], ArrowDown: [1, 1], a: [0, -1], d: [0, 1], w: [1, -1], s: [1, 1] }
    const held = new Map<string, [Axis, number]>()
    let raf = 0
    let last = 0
    const run = (t: number) => {
      const dt = Math.min(0.05, (t - last) / 1000)
      last = t
      for (const [axis, dir] of held.values()) push(axis, dir * dt * KEY_SPEED)
      raf = held.size ? requestAnimationFrame(run) : 0
    }
    const down = (e: KeyboardEvent) => {
      const k = KEYS[e.key]
      if (!k || e.metaKey || e.ctrlKey || !own.current.includes(k[0]) || document.querySelector('[role=dialog]')) return
      e.preventDefault()
      held.set(e.key, k)
      if (!raf) (last = performance.now()), (raf = requestAnimationFrame(run))
    }
    const up = (e: KeyboardEvent) => {
      const k = held.get(e.key)
      if (held.delete(e.key) && k) rest(k[0])
    }
    const blur = () => held.clear()
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', blur)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', blur)
    }
  }, [])

  return (
    <TableLayout
      opponents={p.opponents}
      over={p.over || p.cover}
      dock={
        <div className="hands">
          {mine.map((axis) => (
            <Pad key={axis} axis={axis} disabled={!canAct} label={me === null ? nameOf(seatOf(view, axis)) : 'You'} onMove={(by) => push(axis, by)} onRest={() => rest(axis)} />
          ))}
        </div>
      }
    >
      {(size) => <Cloth {...p} size={size} hands={hands} />}
    </TableLayout>
  )
}

function Cloth({ view, theme, pattern, size, hands }: Props & { pattern: PatternId; size: Size; hands: React.RefObject<Hands> }) {
  const l = useMemo(() => fitSquare(size.w, size.h, 600), [size])
  const S = l.size
  const pal = PALETTE[theme]
  const done = !!view.result
  const cloth = useCanvas(l.width, l.height, `${theme}${done}`, (ctx) => drawSquareBoard(ctx, l, pal, theme, () => void (done || drawPattern(ctx, pattern, S, pal, theme))))
  const sewn = useCanvas(S, S, `${theme}${view.bends.length}`, (ctx) => drawSewn(ctx, pattern, view.bends, S, pal))

  const top = useRef<HTMLCanvasElement>(null)
  const now = useRef(view)
  now.current = view
  useEffect(() => {
    const c = top.current!
    const dpr = Math.min(3, window.devicePixelRatio || 1)
    c.width = c.height = Math.round(S * dpr)
    const ctx = c.getContext('2d')!
    ctx.scale(c.width / S, c.width / S)
    const shown: Pt = [...hands.current.at]
    let was = ''
    let raf = 0
    const frame = () => {
      raf = requestAnimationFrame(frame)
      const v = now.current
      for (const i of [0, 1] as const) {
        const gap = hands.current.at[i] - shown[i]
        shown[i] += Math.abs(gap) < 0.5 ? gap : gap * 0.4
      }
      const key = `${shown[0].toFixed(1)},${shown[1].toFixed(1)},${v.next},${v.off},${!!v.result}`
      if (key === was) return
      was = key
      ctx.clearRect(0, 0, S, S)
      if (v.result) return
      const holes = HOLES[pattern]
      // the hole to go for
      const [x, y] = holes[v.next]
      ctx.beginPath()
      ctx.arc((x * S) / 1000, (y * S) / 1000, S * 0.024, 0, 7)
      ctx.lineWidth = S * 0.007
      ctx.strokeStyle = `rgb(${pal.seats[2]})`
      ctx.stroke()
      drawNeedle(ctx, pattern, shown, holes[v.next - 1], v.off, S, pal)
    }
    frame()
    return () => cancelAnimationFrame(raf)
  }, [S, theme, pattern])

  return (
    <div className={`board${view.off ? ' is-off' : ''}`} style={{ width: l.width, height: l.height }}>
      <canvas ref={cloth} role="img" aria-label={`${nameOfPattern(pattern)}, ${view.bends.length} of ${HOLES[pattern].length - 1} stitches`} />
      <div className="sewing" style={{ left: l.x, top: l.y, width: S, height: S }}>
        <canvas ref={sewn} aria-hidden />
        <canvas ref={top} aria-hidden />
      </div>
    </div>
  )
}

/** Slide a thumb anywhere on it. Only its own direction counts. */
function Pad({ axis, disabled, label, onMove, onRest }: { axis: Axis; disabled: boolean; label: string; onMove: (by: number) => void; onRest: () => void }) {
  const last = useRef<{ id: number; v: number } | null>(null)
  const at = (e: { clientX: number; clientY: number }) => (axis ? e.clientY : e.clientX)
  const end = (e: React.PointerEvent) => {
    if (last.current?.id !== e.pointerId) return
    last.current = null
    onRest()
  }
  return (
    <div
      className={`pad${disabled ? ' is-idle' : ''}`}
      data-axis={axis ? 'y' : 'x'}
      onPointerDown={(e) => {
        if (last.current || disabled) return
        e.preventDefault()
        e.currentTarget.setPointerCapture(e.pointerId)
        last.current = { id: e.pointerId, v: at(e) }
      }}
      onPointerMove={(e) => {
        if (last.current?.id !== e.pointerId) return
        onMove((at(e) - last.current.v) * 2.4)
        last.current.v = at(e)
      }}
      onPointerUp={end}
      onPointerCancel={end}
    >
      <svg width="86" height="34" viewBox="0 0 86 34" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M8 17h70" strokeDasharray="8 7" />
        <path d="M17 7 7 17l10 10M69 7l10 10-10 10" />
      </svg>
      <span>
        <b>{label}</b> {axis ? 'up and down' : 'side to side'}
      </span>
    </div>
  )
}
