import { useEffect, useMemo, useRef, useState } from 'react'
import { haptic, playSound } from '@kit/lib/sound'
import { fitSquare } from '@kit/render/board'
import { PALETTE } from '@kit/render/palette'
import type { BoardProps } from '@kit/table/def'
import { TableLayout, type Size } from '@kit/table/TableLayout'
import { useCanvas } from '@kit/table/useCanvas'
import { Keys } from '@kit/ui/Keys'
import { ERASER, STEPS_MS, gains, plain, prize, type Action, type Line, type View } from '../../shared/game'
import { CHALKS, FULL, chalkGrain, drawLine, drawSlate } from '../render/art'
import './Board.css'

type Props = BoardProps<Action, View>
interface Tool {
  c: number
  w: number
}

export function Board(p: Props) {
  const { view, me } = p
  const [tool, setTool] = useState<Tool>({ c: 0, w: 1 })
  const [typed, setTyped] = useState('')
  useEffect(() => setTyped(''), [view.round, view.phase])
  const waiting = !!p.over
  const mine = me === view.turn && !view.result
  return (
    <TableLayout
      opponents={p.opponents}
      over={p.over || p.cover}
      dock={waiting ? undefined : view.phase === 'show' || view.result ? <Shown {...p} /> : mine ? view.phase === 'draw' ? <Tools {...p} tool={tool} setTool={setTool} /> : undefined : <Guess {...p} typed={typed} setTyped={setTyped} />}
    >
      {(size) => <Cloth {...p} size={size} tool={tool} mine={mine} />}
    </TableLayout>
  )
}

// --- the cloth
function Cloth({ view, theme, canAct, act, size, tool, mine, deadline, nameOf, over, cover }: Props & { size: Size; tool: Tool; mine: boolean }) {
  const l = useMemo(() => fitSquare(size.w, size.h, 620), [size])
  const S = l.size
  const frame = useCanvas(l.width, l.height, theme, (ctx) => drawSlate(ctx, l, PALETTE[theme], theme))
  const drawing = mine && view.phase === 'draw' && canAct

  // whoever draws paints from their own copy, a step ahead of what the room has
  const canvas = useRef<HTMLCanvasElement>(null)
  const own = useRef<Line[]>([])
  const done = useRef({ key: '', lines: 0, points: 0 })
  const key = `${view.round}:${view.wipes}`
  const paint = (ink: Line[]) => {
    const ctx = canvas.current!.getContext('2d')!
    if (done.current.key !== key) {
      ctx.globalCompositeOperation = 'source-over'
      ctx.clearRect(0, 0, FULL, FULL)
      done.current = { key, lines: 0, points: 0 }
    }
    const d = done.current
    for (let i = Math.max(0, d.lines - 1); i < ink.length; i++) {
      const from = i === d.lines - 1 ? d.points : 0
      const n = ink[i].p.length / 2
      if (n <= from) continue
      drawLine(ctx, ink[i], from)
      d.lines = i + 1
      d.points = n
    }
  }
  useEffect(() => {
    if (done.current.key !== key || !drawing) own.current = view.ink.map((x) => ({ ...x, p: [...x.p] }))
    paint(drawing ? own.current : view.ink)
  }, [view.ink, key, drawing])

  const hand = useRef<{ id: number; buf: number[]; started: boolean; timer?: ReturnType<typeof setTimeout>; tool: Tool } | null>(null)
  const latest = useRef(act)
  latest.current = act
  const flush = () => {
    const h = hand.current
    if (!h) return
    clearTimeout(h.timer)
    h.timer = undefined
    while (h.buf.length) {
      const p = h.buf.splice(0, 100)
      latest.current(h.started ? { t: 'more', p } : { t: 'line', ...h.tool, p })
      h.started = true
    }
  }
  const add = (e: { clientX: number; clientY: number }) => {
    const h = hand.current!
    const r = canvas.current!.getBoundingClientRect()
    const at = (v: number) => Math.min(FULL, Math.max(0, Math.round(v * FULL)))
    const [x, y] = [at((e.clientX - r.left) / r.width), at((e.clientY - r.top) / r.height)]
    const { p } = own.current.at(-1)!
    if (p.length && Math.hypot(x - p.at(-2)!, y - p.at(-1)!) < 5) return
    p.push(x, y)
    h.buf.push(x, y)
    h.timer ??= setTimeout(flush, 50)
  }
  const down = (e: React.PointerEvent) => {
    if (!drawing || hand.current || e.button > 0) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    hand.current = { id: e.pointerId, buf: [], started: false, tool }
    own.current.push({ ...tool, p: [] })
    add(e)
    paint(own.current)
  }
  const move = (e: React.PointerEvent) => {
    if (hand.current?.id !== e.pointerId || !drawing) return
    const all = e.nativeEvent.getCoalescedEvents?.() ?? []
    for (const x of all.length ? all : [e.nativeEvent]) add(x)
    paint(own.current)
  }
  const up = (e: React.PointerEvent) => {
    if (hand.current?.id !== e.pointerId) return
    flush()
    hand.current = null
  }
  useEffect(() => {
    if (!drawing) hand.current = null
  }, [drawing])

  return (
    <div className="board" style={{ width: l.width, height: l.height }}>
      <canvas ref={frame} aria-hidden />
      <div className={`chalk${drawing ? ' is-mine' : ''}`} style={{ left: l.x, top: l.y, width: S, height: S }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <canvas ref={canvas} width={FULL} height={FULL} style={{ maskImage: chalkGrain(), WebkitMaskImage: chalkGrain() }} role="img" aria-label={view.phase === 'pick' ? 'Empty cloth' : `${nameOf(view.turn)} drawing`} />
        {!over && !cover && !view.result && view.phase === 'pick' && (
          <div className="chalk-pick">
            {mine ? (
              <>
                <p>Pick one to draw</p>
                {view.choices.map((w, i) => (
                  <button key={w} type="button" className="btn" disabled={!canAct} onClick={() => act({ t: 'choose', i })}>
                    {w}
                  </button>
                ))}
              </>
            ) : (
              <p>{nameOf(view.turn)} is picking a word</p>
            )}
          </div>
        )}
        {deadline !== null && !view.result && view.phase !== 'show' && <Clock until={deadline + (view.phase === 'draw' ? STEPS_MS.slice(view.step + 1).reduce((a, b) => a + b, 0) : 0)} />}
      </div>
    </div>
  )
}

function Clock({ until }: { until: number }) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(t)
  }, [])
  const s = Math.max(0, Math.ceil((until - now) / 1000))
  useEffect(() => {
    if (s <= 5 && s > 0) playSound('tick', { volume: 0.4 })
  }, [s])
  return (
    <span className={`chalk-clock${s <= 10 ? ' is-low' : ''}`} role="timer" aria-label={`${s} seconds left`}>
      {s}
    </span>
  )
}

// --- below it
function Tools({ act, canAct, tool, setTool, view }: Props & { tool: Tool; setTool: (t: Tool) => void }) {
  return (
    <div className="chalk-tools">
      <div className="chalks" role="radiogroup" aria-label="Chalk">
        {CHALKS.map(({ name, color }, c) => (
          <button key={name} type="button" role="radio" aria-checked={tool.c === c} aria-label={name} className="stick" style={{ '--chalk': color } as React.CSSProperties} onClick={() => setTool({ ...tool, c })} />
        ))}
      </div>
      <div className="chalks">
        {['Thin', 'Medium', 'Thick'].map((name, w) => (
          <button key={name} type="button" aria-pressed={tool.w === w} aria-label={name} className="btn dock-btn chalk-size" onClick={() => setTool({ ...tool, w })}>
            <i style={{ width: 6 + w * 6, height: 6 + w * 6 }} />
          </button>
        ))}
        <button type="button" aria-pressed={tool.c === ERASER} className="btn dock-btn" onClick={() => setTool({ ...tool, c: tool.c === ERASER ? 0 : ERASER })}>
          Rub
        </button>
        <button type="button" className="btn dock-btn" disabled={!canAct || !view.ink.length} onClick={() => act({ t: 'undo' })}>
          Undo
        </button>
        <button type="button" className="btn dock-btn" disabled={!canAct || !view.ink.length} onClick={() => act({ t: 'clear' })}>
          Clear
        </button>
      </div>
    </div>
  )
}

function Guess({ view, me, canAct, act, toast, typed, setTyped }: Props & { typed: string; setTyped: (f: string | ((t: string) => string)) => void }) {
  const [shake, setShake] = useState(0)
  const got = me !== null && view.found.includes(me)
  const on = canAct && view.phase === 'draw' && !got
  const length = plain(view.mask).length
  const press = (k: string) => {
    if (!on) return
    haptic(6)
    if (k === '-') return setTyped((t) => t.slice(0, -1))
    if (k !== '+') return setTyped((t) => (t + k).slice(0, length))
    if (typed.length < length) return typed && toast(`It has ${length} letters`)
    act({ t: 'guess', word: typed.toLowerCase() })
    setTyped('')
    setShake((n) => n + 1) // gone again if it was right: this row is replaced by the word
  }
  let at = -1
  return (
    <div className="chalk-guess">
      <div key={shake} className={`slots${shake && !got ? ' is-no' : ''}`} style={{ '--n': view.mask.length || 1 } as React.CSSProperties} aria-label={got ? view.mask : `${length} letters`}>
        {[...view.mask].map((c, i) => {
          if (c === ' ') return <span key={i} className="slot-gap" />
          at++
          const own = !got && typed[at]
          return (
            <span key={i} className={`slot${own ? ' is-typed' : c !== '.' ? ' is-hint' : ''}`}>
              {own || (c === '.' ? '' : c)}
            </span>
          )
        })}
      </div>
      <div className="chalk-keys">
        <div className={got ? 'is-away' : undefined} aria-hidden={got}>
          <Keys disabled={!on} onKey={press} enter="Guess" />
        </div>
        {got && (
          <p className="chalk-got">
            <strong>You got it!</strong> +{prize(view.found.indexOf(me!))}
          </p>
        )}
      </div>
    </div>
  )
}

function Shown({ view, nameOf }: Props) {
  const all = gains(view)
  return (
    <div className="chalk-shown">
      <strong>{view.word}</strong>
      <p>{all.length ? all.map(({ seat, n }) => `${nameOf(seat)} +${n}`).join('  ·  ') : 'Nobody got it'}</p>
    </div>
  )
}
