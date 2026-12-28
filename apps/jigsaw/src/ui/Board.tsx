import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { haptic, playSound } from '@kit/lib/sound'
import type { Theme } from '@kit/lib/theme'
import { Chooser } from '@kit/pictures/Chooser'
import { SCENES } from '@kit/pictures/scenes'
import { fitSquare } from '@kit/render/board'
import { drawFrame, drawRimShadow, rr } from '@kit/render/hoop'
import { PALETTE } from '@kit/render/palette'
import type { BoardProps } from '@kit/table/def'
import { TableLayout, type Size } from '@kit/table/TableLayout'
import { useCanvas } from '@kit/table/useCanvas'
import { SIZES, isEdge, trayOrder, type Action, type View } from '../../shared/game'
import { PAD, cutEdges, drawPuzzlePiece } from '../render/pieces'
import { prefs } from '../prefs'
import './Board.css'

type Props = BoardProps<Action, View>
const SEND_MS = 90 // how often friends see your piece move

interface Drag {
  p: number
  x: number // where it is, in boards
  y: number
  fromTray: boolean
}

export function Board(p: Props) {
  const { view, over } = p
  if (!view.pic)
    return (
      <TableLayout opponents={p.opponents} over={over || p.cover}>
        {() => (over ? <span /> : <Choose {...p} />)}
      </TableLayout>
    )
  return <Table key={`${p.gameKey}|${view.pic}`} {...p} />
}

function Choose({ canAct, act }: Props) {
  const [n, setN] = useState(prefs.get().size)
  return (
    <Chooser
      disabled={!canAct}
      onPick={(pic) => (prefs.set({ size: n }), act({ t: 'pick', pic, n }))}
      note={(id) => (prefs.get().done.includes(`${id}${n}`) ? 'Done' : null)}
      head={
        <div className="chooser-size" role="radiogroup" aria-label="How many pieces">
          {SIZES.map((s) => (
            <button key={s} type="button" role="radio" aria-checked={s === n} onClick={() => setN(s)}>
              {s * s}
            </button>
          ))}
          <span>pieces</span>
        </div>
      }
    />
  )
}

/** The picture itself, once it has loaded. */
function usePicture(id: string) {
  const [img, setImg] = useState<HTMLImageElement | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const i = new Image()
    i.onload = () => setImg(i)
    i.onerror = () => {
      i.onerror = () => setFailed(true)
      i.src = `/pictures/${id}-small.webp` // offline: the little one is always here
    }
    i.src = `/pictures/${id}.webp`
    return () => void (i.onload = i.onerror = null)
  }, [id])
  return { img, failed }
}

function Table(p: Props) {
  const { view, theme, canAct, act, me } = p
  const { n, cut } = view
  const { img, failed } = usePicture(view.pic!)
  const cuts = useMemo(() => cutEdges(n, cut), [n, cut])
  const order = useMemo(() => trayOrder(n * n, cut), [n, cut])
  const [edges, setEdges] = useState(false)
  const [peek, setPeek] = useState(false)
  const [drag, setDrag] = useState<Drag | null>(null)
  const cloth = useRef<HTMLDivElement>(null)
  const tray = useRef<HTMLDivElement>(null)
  const live = useRef({ view, canAct, act })
  live.current = { view, canAct, act }
  const stop = useRef<(() => void) | null>(null)
  useEffect(() => () => stop.current?.(), [])

  const grab = (e: React.PointerEvent, id: number, fromTray: boolean) => {
    const { view: v, canAct: can } = live.current
    if (!can || e.button > 0 || stop.current || v.held[id] !== null || v.by[id] !== null) return
    if (e.pointerType === 'mouse') e.preventDefault() // or it selects, and then drags the selection
    const pointer = e.pointerId
    const touch = e.pointerType !== 'mouse'
    const box = cloth.current!.getBoundingClientRect()
    const s = box.width / n
    const [sx, sy] = [e.clientX, e.clientY]
    // where in the piece the finger is; a finger hides what's under it, so the piece rides above
    const own = (e.currentTarget as HTMLElement).parentElement!.getBoundingClientRect()
    const scale = own.width / (s * (1 + 2 * PAD))
    const [gx, gy] = [(sx - own.left) / scale - PAD * s, (sy - own.top) / scale - PAD * s]
    const rise = touch ? Math.min(46, s * 0.55) : 0
    let on = false
    let sent = 0
    const spot = (m: PointerEvent) => ({ x: Math.min(1.9, Math.max(-0.9, (m.clientX - box.left - gx) / box.width)), y: Math.min(1.9, Math.max(-0.9, (m.clientY - box.top - gy - rise) / box.height)) })
    const lift = (m: PointerEvent) => {
      on = true
      live.current.act({ t: 'take', p: id })
      playSound('tick', { volume: 0.5 })
      haptic(8)
      setDrag({ p: id, ...spot(m), fromTray })
    }
    const move = (m: PointerEvent) => {
      if (m.pointerId !== pointer) return
      const [dx, dy] = [m.clientX - sx, m.clientY - sy]
      if (!on) {
        // in the tray, sideways is scrolling and upwards is picking up
        if (fromTray && touch ? dy > -7 || Math.abs(dx) > -dy * 1.6 : Math.hypot(dx, dy) < 4) return
        lift(m)
      }
      const at = spot(m)
      setDrag({ p: id, ...at, fromTray })
      const now = performance.now()
      if (p.online && now - sent > SEND_MS) {
        sent = now
        live.current.act({ t: 'move', p: id, ...at })
      }
    }
    const done = (m: PointerEvent) => {
      if (m.pointerId !== pointer) return
      stop.current?.()
      if (!on) return
      setDrag(null)
      const at = spot(m)
      const { act: go } = live.current // if it was someone else's after all, the rules say no
      const t = tray.current!.getBoundingClientRect()
      const inTray = m.type === 'pointercancel' || (m.clientX > t.left && m.clientX < t.right && m.clientY > t.top && m.clientY < t.bottom)
      if (inTray) return go({ t: 'back', p: id })
      go({ t: 'drop', p: id, x: Math.min(1.02 - 0.5 / n, Math.max(-0.5 / n, at.x)), y: Math.min(1.02 - 0.5 / n, Math.max(-0.5 / n, at.y)) })
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', done)
    window.addEventListener('pointercancel', done)
    stop.current = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', done)
      window.removeEventListener('pointercancel', done)
      stop.current = null
    }
  }
  const take = useRef(grab)
  take.current = grab

  const inTray = order.filter((id) => view.by[id] === null && (drag?.p === id ? drag.fromTray : view.at[id] === null && view.held[id] === null) && (!edges || isEdge(id, n)))
  const loose = order.filter((id) => view.by[id] === null && view.at[id] !== null && drag?.p !== id)
  const shared = { n, cuts, img, theme, take }
  return (
    <TableLayout
      opponents={p.opponents}
      over={p.over || p.cover}
      dock={
        <div className="jig-dock">
          <div className="jig-tools">
            <button type="button" className="btn dock-btn" aria-pressed={edges} onClick={() => setEdges(!edges)}>
              {edges ? 'All pieces' : 'Edges only'}
            </button>
            <button type="button" className="btn dock-btn" aria-pressed={peek} onClick={() => setPeek(!peek)}>
              {peek ? 'Hide picture' : 'See picture'}
            </button>
          </div>
          <div className="jig-tray" ref={tray} onWheel={(e) => (e.currentTarget.scrollLeft += e.deltaY)} aria-label="Loose pieces">
            {inTray.map((id) => (
              <span key={id} className={`jig-slot${drag?.p === id ? ' is-gone' : ''}`}>
                <Piece {...shared} id={id} s={72} tray />
              </span>
            ))}
            {!inTray.length && !view.result && <p className="jig-empty">{edges ? 'No edges left here' : 'No pieces left here'}</p>}
          </div>
        </div>
      }
    >
      {(size) => (
        <Cloth size={size} theme={theme} pic={view.pic!} peek={peek || failed} cloth={cloth}>
          {(b) => {
            const s = b / n
            return (
              <>
                {view.by.map((by, id) => (by === null ? null : <Piece key={id} {...shared} id={id} s={s} x={(id % n) * s} y={Math.floor(id / n) * s} sewn />))}
                {loose.map((id) => (
                  <Piece key={id} {...shared} id={id} s={s} x={view.at[id]![0] * b} y={view.at[id]![1] * b} who={view.held[id] === null || view.held[id] === me ? null : p.nameOf(view.held[id]!)} tone={view.held[id] ?? 0} />
                ))}
                {drag && <Piece key={drag.p} {...shared} id={drag.p} s={s} x={drag.x * b} y={drag.y * b} up />}
              </>
            )
          }}
        </Cloth>
      )}
    </TableLayout>
  )
}

function Cloth({ size, theme, pic, peek, cloth, children }: { size: Size; theme: Theme; pic: keyof typeof SCENES; peek: boolean; cloth: React.RefObject<HTMLDivElement | null>; children: (board: number) => React.ReactNode }) {
  const l = useMemo(() => fitSquare(size.w, size.h, 600), [size])
  const canvas = useCanvas(l.width, l.height, theme, (ctx) => {
    ctx.beginPath()
    rr(ctx, l.inner)
    ctx.fillStyle = theme === 'light' ? 'rgba(255, 253, 246, 0.5)' : 'rgba(255, 226, 190, 0.06)'
    ctx.fill()
    drawRimShadow(ctx, l, PALETTE[theme])
    drawFrame(ctx, l, PALETTE[theme])
  })
  return (
    <div className="board jig-board" style={{ width: l.width, height: l.height }}>
      <canvas ref={canvas} aria-hidden />
      <div className="jig" ref={cloth} style={{ left: l.x, top: l.y, width: l.size, height: l.size }}>
        <img className={`jig-ghost${peek ? ' is-peek' : ''}`} src={`/pictures/${pic}.webp`} alt={SCENES[pic].name} draggable={false} />
        {children(l.size)}
      </div>
    </div>
  )
}

interface PieceProps {
  id: number
  n: number
  cuts: ReturnType<typeof cutEdges>
  img: HTMLImageElement | null
  theme: Theme
  s: number
  x?: number
  y?: number
  tray?: boolean
  sewn?: boolean
  up?: boolean
  who?: string | null
  tone?: number
  take: React.RefObject<(e: React.PointerEvent, id: number, tray: boolean) => void>
}
const Piece = memo(function Piece({ id, n, cuts, img, theme, s, x, y, tray, sewn, up, who, tone = 0, take }: PieceProps) {
  const full = s * (1 + 2 * PAD)
  const canvas = useCanvas(full, full, `${theme}|${id}|${!!img}`, (ctx) => {
    ctx.clearRect(0, 0, full, full)
    if (img) drawPuzzlePiece(ctx, img, id, n, cuts, s, theme)
  })
  return (
    <div
      className={`jig-piece${sewn ? ' is-sewn' : ''}${up ? ' is-up' : ''}${who ? ' is-theirs' : ''}`}
      style={tray ? { width: full, height: full } : { width: full, height: full, transform: `translate(${x! - PAD * s}px, ${y! - PAD * s}px)` }}
      data-piece={id}
      data-tray={tray || undefined}
    >
      <canvas ref={canvas} style={{ width: full, height: full }} aria-label={sewn ? undefined : `Piece ${id + 1}`} />
      {!sewn && !up && <span className="jig-grip" onPointerDown={(e) => take.current(e, id, !!tray)} style={{ inset: PAD * s * (tray ? 0 : 0.5) }} />}
      {who && <b className={`jig-who is-t${tone % 4}`}>{who}</b>}
    </div>
  )
})
