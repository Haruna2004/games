import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { fitSquare } from '@kit/render/board'
import type { BoardProps } from '@kit/table/def'
import { TableLayout, type Size } from '@kit/table/TableLayout'
import { useCanvas } from '@kit/table/useCanvas'
import { from, legalMoves, promo, to } from '../../shared/engine'
import { checked, kingSquare, sideOf, type Action, type View } from '../../shared/game'
import { drawChessBoard } from '../render/board'
import { manSprite } from '../render/men'
import { taken, track, type Man } from './men'
import './Board.css'

type Props = BoardProps<Action, View>
const NAMES = ['', 'pawn', 'knight', 'bishop', 'rook', 'queen', 'king']
const square = (s: number) => `${'abcdefgh'[s & 7]}${8 - (s >> 3)}`

export function Board(p: Props) {
  const { view, me, online, act } = p
  const mySide = me === null ? 1 : sideOf(view, me)
  const [sure, setSure] = useState(false) // resigning takes two taps
  useEffect(() => setSure(false), [view.ply])
  const live = online && view.active[me ?? 0] && !view.result && p.over === null
  const offered = view.offer !== null && view.offer !== me
  const row = (side: 1 | -1) => (
    <span className="taken" aria-label={`Captured ${side === 1 ? 'white' : 'black'} pieces`}>
      {taken(view.pos.board, side).map((v, i) => (
        <img key={i} src={manSprite(v, p.theme, 24)} width={24} height={24} alt="" />
      ))}
    </span>
  )
  return (
    <TableLayout
      opponents={p.opponents}
      over={p.over || p.cover}
      dock={
        <div className="chess-dock">
          <div className="chess-taken">
            {row(-mySide as 1 | -1)}
            {row(mySide)}
          </div>
          {live && (
            <div className="chess-btns">
              <button type="button" className={`btn dock-btn${offered ? ' is-primary' : ''}`} disabled={view.offer === me} onClick={() => act({ t: 'draw' })}>
                {offered ? 'Accept draw' : view.offer === me ? 'Draw offered' : 'Offer draw'}
              </button>
              <button type="button" className="btn dock-btn" onClick={() => (sure ? act({ t: 'resign' }) : setSure(true))} onBlur={() => setSure(false)}>
                {sure ? 'Sure?' : 'Resign'}
              </button>
            </div>
          )}
        </div>
      }
    >
      {(size) => <Squares key={p.gameKey} {...p} size={size} flipped={mySide === -1} />}
    </TableLayout>
  )
}

function Squares({ view, theme, canAct, act, size, flipped }: Props & { size: Size; flipped: boolean }) {
  const l = useMemo(() => fitSquare(size.w, size.h), [size])
  const s = l.size / 8
  const canvas = useCanvas(l.width, l.height, `${theme}${flipped}`, (ctx) => drawChessBoard(ctx, l, theme, flipped))
  const { board } = view.pos

  const [men, setMen] = useState<Man[]>(() => track([], board))
  useEffect(() => setMen((m) => track(m, board)), [board])

  const moves = useMemo(() => (canAct ? legalMoves(view.pos) : []), [canAct, view.pos])
  const [picked, setPicked] = useState<number | null>(null)
  const [drag, setDrag] = useState<{ sq: number; x: number; y: number } | null>(null)
  const [choose, setChoose] = useState<{ a: number; z: number } | null>(null)
  const down = useRef<{ sq: number; x: number; y: number; was: boolean } | null>(null)
  const dropped = useRef<number | null>(null) // a dragged man is already there: no glide
  useEffect(() => {
    setPicked(null)
    setDrag(null)
    setChoose(null)
    down.current = null
  }, [view.ply, canAct])

  const targets = picked === null ? [] : moves.filter((m) => from(m) === picked).map(to)
  const place = (sq: number) => {
    const at = flipped ? 63 - sq : sq
    return { x: (at & 7) * s, y: (at >> 3) * s }
  }
  const tryMove = (a: number, z: number) => {
    const options = moves.filter((m) => from(m) === a && to(m) === z)
    if (!options.length) return false
    if (options.length > 1) setChoose({ a, z })
    else act({ t: 'move', m: options[0] })
    return true
  }
  const press = (sq: number) => {
    if (picked !== null && tryMove(picked, sq)) return
    setPicked(sq !== picked && moves.some((m) => from(m) === sq) ? sq : null)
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
    if (!canAct || choose || e.button) return
    const p = where(e)
    dropped.current = null
    if (p.sq >= 0 && moves.some((m) => from(m) === p.sq)) {
      down.current = { ...p, was: picked === p.sq }
      box.current!.setPointerCapture(e.pointerId)
      setPicked(p.sq)
    } else {
      if (picked !== null && p.sq >= 0) tryMove(picked, p.sq)
      setPicked(null)
    }
  }
  const onMove = (e: PointerEvent) => {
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
    dropped.current = d.sq
    if (p.sq >= 0 && p.sq !== d.sq) tryMove(d.sq, p.sq)
  }

  const king = checked(view.pos) ? kingSquare(board, view.pos.side) : -1
  const aim = drag ? Math.floor(drag.y / s) * 8 + Math.floor(drag.x / s) : -1
  const mark = (sq: number, cls: string) => {
    const { x, y } = place(sq)
    return <span key={cls + sq} className={`mark ${cls}`} style={{ width: s, height: s, transform: `translate(${x}px, ${y}px)` }} />
  }
  return (
    <div className="board" style={{ width: l.width, height: l.height }}>
      <canvas ref={canvas} aria-hidden />
      <div ref={box} className={`chess${canAct ? ' is-live' : ''}`} style={{ left: l.x, top: l.y, width: l.size, height: l.size }} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={() => ((down.current = null), setDrag(null))}>
        {view.last !== null && [from(view.last), to(view.last)].map((q) => mark(q, 'is-last'))}
        {king >= 0 && mark(king, 'is-check')}
        {picked !== null && mark(picked, 'is-picked')}
        {men.map((m) => {
          const held = drag?.sq === m.sq
          const at = held ? { x: drag.x - s / 2, y: drag.y - s * 0.85 } : place(m.sq)
          const still = view.last !== null && dropped.current === from(view.last) && to(view.last) === m.sq
          return (
            <img
              key={m.id}
              className={`man${held ? ' is-held' : ''}${still ? ' is-still' : ''}`}
              src={manSprite(m.piece, theme, s)}
              alt=""
              draggable={false}
              style={{ width: s, height: s, transform: `translate(${at.x}px, ${at.y}px)${held ? ' scale(1.35)' : ''}` }}
            />
          )
        })}
        {[...new Set(targets)].map((q) => mark(q, `is-target${board[q] ? ' is-capture' : ''}${aim >= 0 && (flipped ? 63 - aim : aim) === q ? ' is-aim' : ''}`))}
        <div className="chess-grid">
          {Array.from({ length: 64 }, (_, i) => {
            const sq = flipped ? 63 - i : i
            const v = board[sq]
            return <button key={sq} type="button" tabIndex={canAct ? 0 : -1} data-sq={square(sq)} data-silent aria-label={`${square(sq)}${v ? `, ${v > 0 ? 'white' : 'black'} ${NAMES[Math.abs(v)]}` : ''}`} aria-pressed={picked === sq} onClick={(e) => e.detail === 0 && canAct && press(sq)} />
          })}
        </div>
      </div>
      {choose && (
        <div className="promo-wrap" onPointerDown={(e) => e.target === e.currentTarget && setChoose(null)}>
          <div className="promo linen-panel" role="dialog" aria-label="Promote to">
            {moves
              .filter((m) => from(m) === choose.a && to(m) === choose.z)
              .map((m) => (
                <button key={m} type="button" aria-label={NAMES[promo(m)]} onClick={() => act({ t: 'move', m })}>
                  <img src={manSprite(promo(m) * view.pos.side, theme, 56)} width={56} height={56} alt="" />
                </button>
              ))}
          </div>
        </div>
      )}
    </div>
  )
}
