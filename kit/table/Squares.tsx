// An 8 x 8 board of men that glide, drag, or move with two taps. Chess and checkers bring the rules.
import { useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { fitSquare, type SquareBoard } from '../render/board'
import type { Ctx } from '../render/thread'
import type { Theme } from '../lib/theme'
import { track, type Man } from './men'
import type { Size } from './TableLayout'
import { useCanvas } from './useCanvas'
import './Squares.css'

interface Props {
  size: Size
  theme: Theme
  flipped: boolean
  /** 64 squares, 0 = empty, sign = side. */
  board: number[]
  /** Changes with every move. */
  ply: number
  live: boolean
  /** Every [from, to] you may play right now. */
  moves: (readonly [number, number])[]
  onMove: (from: number, to: number) => void
  draw: (ctx: Ctx, l: SquareBoard) => void
  sprite: (piece: number, size: number) => string
  /** "white pawn", for screen readers. */
  describe: (piece: number) => string
  /** Squares of the last move, first to last. */
  last: number[]
  alarm?: number // a king in check
  /** Men that can move, shown when it isn't obvious. */
  hint?: number[]
  children?: ReactNode
}
const square = (s: number) => `${'abcdefgh'[s & 7]}${8 - (s >> 3)}`

export function Squares({ size, theme, flipped, board, ply, live, moves, onMove, draw, sprite, describe, last, alarm = -1, hint = [], children }: Props) {
  const l = useMemo(() => fitSquare(size.w, size.h), [size])
  const s = l.size / 8
  const canvas = useCanvas(l.width, l.height, `${theme}${flipped}`, (ctx) => draw(ctx, l))

  const [men, setMen] = useState<Man[]>(() => track([], board))
  useEffect(() => setMen((m) => track(m, board)), [board])

  const [picked, setPicked] = useState<number | null>(null)
  const [drag, setDrag] = useState<{ sq: number; x: number; y: number } | null>(null)
  const down = useRef<{ sq: number; x: number; y: number; was: boolean } | null>(null)
  const [dropped, setDropped] = useState<number | null>(null) // a dragged man is already there: no glide
  useEffect(() => {
    // mid-jump there is only one man to move, so keep hold of it
    const only = new Set(moves.map((m) => m[0]))
    setPicked(live && last.length > 1 && only.size === 1 && only.has(last[last.length - 1]) ? last[last.length - 1] : null)
    setDrag(null)
    down.current = null
  }, [ply, live])

  const can = (sq: number) => moves.some((m) => m[0] === sq)
  const targets = picked === null ? [] : moves.filter((m) => m[0] === picked).map((m) => m[1])
  const place = (sq: number) => {
    const at = flipped ? 63 - sq : sq
    return { x: (at & 7) * s, y: (at >> 3) * s }
  }
  const tryMove = (a: number, z: number) => {
    if (!moves.some((m) => m[0] === a && m[1] === z)) return false
    onMove(a, z)
    return true
  }
  const press = (sq: number) => {
    if (picked !== null && tryMove(picked, sq)) return
    setPicked(sq !== picked && can(sq) ? sq : null)
  }

  const box = useRef<HTMLDivElement>(null)
  const where = (e: PointerEvent) => {
    const r = box.current!.getBoundingClientRect()
    const x = e.clientX - r.left
    const y = e.clientY - r.top
    const at = x < 0 || y < 0 || x >= l.size || y >= l.size ? -1 : Math.floor(y / s) * 8 + Math.floor(x / s)
    return { x, y, sq: at < 0 ? -1 : flipped ? 63 - at : at }
  }
  const onDown = (e: PointerEvent) => {
    if (!live || e.button) return
    const p = where(e)
    setDropped(null)
    if (p.sq >= 0 && can(p.sq)) {
      down.current = { ...p, was: picked === p.sq }
      box.current!.setPointerCapture(e.pointerId)
      setPicked(p.sq)
    } else {
      if (picked !== null && p.sq >= 0) tryMove(picked, p.sq)
      setPicked(null)
    }
  }
  const onDrag = (e: PointerEvent) => {
    const d = down.current
    if (!d) return
    const p = where(e)
    if (drag || Math.hypot(p.x - d.x, p.y - d.y) > 6) setDrag({ sq: d.sq, x: p.x, y: p.y })
  }
  const onUp = (e: PointerEvent) => {
    const d = down.current
    down.current = null
    if (!d) return
    if (!drag) return d.was ? setPicked(null) : undefined
    setDrag(null)
    const p = where(e)
    setDropped(d.sq)
    if (p.sq >= 0 && p.sq !== d.sq) tryMove(d.sq, p.sq)
  }

  const aim = drag ? Math.floor(drag.y / s) * 8 + Math.floor(drag.x / s) : -1
  const mark = (sq: number, cls: string) => {
    const { x, y } = place(sq)
    return <span key={cls + sq} className={`mark ${cls}`} style={{ width: s, height: s, transform: `translate(${x}px, ${y}px)` }} />
  }
  return (
    <div className="board" style={{ width: l.width, height: l.height }}>
      <canvas ref={canvas} aria-hidden />
      <div ref={box} className={`squares${live ? ' is-live' : ''}`} style={{ left: l.x, top: l.y, width: l.size, height: l.size }} onPointerDown={onDown} onPointerMove={onDrag} onPointerUp={onUp} onPointerCancel={() => ((down.current = null), setDrag(null))}>
        {[...new Set(last)].map((q) => mark(q, 'is-last'))}
        {alarm >= 0 && mark(alarm, 'is-check')}
        {picked !== null && mark(picked, 'is-picked')}
        {live && picked === null && hint.map((q) => mark(q, 'is-hint'))}
        {men.map((m) => {
          const held = drag?.sq === m.sq
          const at = held ? { x: drag.x - s / 2, y: drag.y - s * 0.85 } : place(m.sq)
          const still = dropped !== null && dropped === last[last.length - 2] && last[last.length - 1] === m.sq
          return (
            <img
              key={m.id}
              className={`man${held ? ' is-held' : ''}${still ? ' is-still' : ''}`}
              src={sprite(m.piece, s)}
              alt=""
              draggable={false}
              style={{ width: s, height: s, transform: `translate(${at.x}px, ${at.y}px)${held ? ' scale(1.35)' : ''}` }}
            />
          )
        })}
        {[...new Set(targets)].map((q) => mark(q, `is-target${board[q] ? ' is-capture' : ''}${aim >= 0 && (flipped ? 63 - aim : aim) === q ? ' is-aim' : ''}`))}
        <div className="squares-grid">
          {Array.from({ length: 64 }, (_, i) => {
            const sq = flipped ? 63 - i : i
            return <button key={sq} type="button" tabIndex={live ? 0 : -1} data-sq={square(sq)} data-silent aria-label={`${square(sq)}${board[sq] ? `, ${describe(board[sq])}` : ''}`} aria-pressed={picked === sq} onClick={(e) => e.detail === 0 && live && press(sq)} />
          })}
        </div>
      </div>
      {children}
    </div>
  )
}
