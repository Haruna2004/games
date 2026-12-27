import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { haptic, playSound } from '@kit/lib/sound'
import type { BoardProps } from '@kit/table/def'
import { TableLayout, type Size } from '@kit/table/TableLayout'
import { useCanvas } from '@kit/table/useCanvas'
import { Sheet } from '@kit/ui/Sheet'
import { BLANK, N, RACK, hasWords, known, read, shuffle, type Action, type Placed, type View } from '../../shared/game'
import { drawWordBoard, fitCloth } from '../render/board'
import { loadWords } from '../words'
import { Patch } from './Patch'
import './Board.css'

type Props = BoardProps<Action, View>
interface Tile {
  id: number
  l: string
}
interface Spot {
  i: number
  l: string // the letter shown: a blank stands for one
}
const ALPHABET = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ']
let nextId = 1

/** Keeps the order you put your letters in, as used ones go and new ones come. */
function sync(old: Tile[], rack: string[]): Tile[] {
  const left = rack.slice()
  const kept = old.filter((t) => {
    const i = left.indexOf(t.l)
    if (i < 0) return false
    left.splice(i, 1)
    return true
  })
  return [...kept, ...left.map((l) => ({ id: nextId++, l }))]
}

export function Board(p: Props) {
  return <Game key={`${p.gameKey}:${p.me === null ? p.view.seat : ''}`} {...p} />
}

function Game(p: Props) {
  const { view, canAct, act, toast } = p
  const [tiles, setTiles] = useState<Tile[]>(() => sync([], view.rack))
  const [laid, setLaid] = useState<Record<number, Spot>>({})
  const [picked, setPicked] = useState<number | null>(null)
  const [naming, setNaming] = useState<{ id: number; i: number } | null>(null)
  const [swapping, setSwapping] = useState<number[] | null>(null)
  const [ready, setReady] = useState(hasWords())
  useEffect(() => {
    let on = true
    if (!ready)
      loadWords().then(
        () => on && setReady(true),
        () => on && toast('Go online once to get the word list'),
      )
    return () => {
      on = false
    }
  }, [ready, view.ply])

  // someone played: keep what you were planning, unless the square went or the letters did
  const rackKey = view.rack.join('')
  useEffect(() => {
    const next = sync(tiles, view.rack)
    setTiles(next)
    setLaid((l) => Object.fromEntries(Object.entries(l).filter(([id, s]) => !view.board[s.i] && next.some((t) => t.id === Number(id)))))
    setPicked(null)
    setSwapping(null)
  }, [view.ply, rackKey])

  const placed: Placed[] = tiles.flatMap((t) => (laid[t.id] ? [t.l === BLANK ? { ...laid[t.id], blank: true as const } : { ...laid[t.id] }] : []))
  const play = useMemo(() => (placed.length ? read(view.board, placed) : null), [view.board, laid, tiles])
  const bad = play && typeof play !== 'string' && ready ? play.words.filter((w) => !known(w)) : []
  const good = play && typeof play !== 'string' && !bad.length
  const atSpot = new Map(tiles.flatMap((t) => (laid[t.id] ? [[laid[t.id].i, t] as const] : [])))

  const put = (id: number, i: number) => {
    const t = tiles.find((x) => x.id === id)!
    if (view.board[i] || (atSpot.has(i) && atSpot.get(i)!.id !== id)) return
    setPicked(null)
    playSound('drop', { rate: 1.25, volume: 0.6 })
    haptic(8)
    if (t.l === BLANK && !laid[id]) setNaming({ id, i })
    else setLaid((l) => ({ ...l, [id]: { i, l: l[id]?.l ?? t.l } }))
  }
  const lift = (id: number) => setLaid((l) => Object.fromEntries(Object.entries(l).filter(([k]) => Number(k) !== id)))
  const submit = () => {
    if (!play) return toast('Place some letters first')
    if (typeof play === 'string') return toast(play)
    if (!ready) return toast('Still fetching the word list')
    if (bad.length) return toast(`${bad[0]} isn't in the word list`)
    act({ t: 'place', tiles: placed })
  }

  // --- drag, or tap a letter and then a square
  const boardBox = useRef<HTMLDivElement>(null)
  const rackBox = useRef<HTMLDivElement>(null)
  const down = useRef<{ id: number; x: number; y: number } | null>(null)
  const [drag, setDrag] = useState<{ id: number; x: number; y: number; over: number } | null>(null)
  // a finger hides what it holds, so the letter floats just above it
  const LIFT = 26
  const squareAt = (x: number, y: number) => {
    const r = boardBox.current!.getBoundingClientRect()
    const c = Math.floor(((x - r.left) / r.width) * N)
    const w = Math.floor(((y - r.top) / r.height) * N)
    return c < 0 || w < 0 || c >= N || w >= N ? -1 : w * N + c
  }
  const onDown = (id: number) => (e: PointerEvent) => {
    if (e.button || p.cover) return
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    down.current = { id, x: e.clientX, y: e.clientY }
  }
  const onMove = (e: PointerEvent) => {
    const d = down.current
    if (!d || (!drag && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6)) return
    const y = e.clientY - (e.pointerType === 'mouse' ? 0 : LIFT)
    const over = squareAt(e.clientX, y)
    setDrag({ id: d.id, x: e.clientX, y, over: over >= 0 && !view.board[over] && (atSpot.get(over)?.id ?? d.id) === d.id ? over : -1 })
  }
  const onUp = (e: PointerEvent) => {
    const d = down.current
    down.current = null
    if (!d) return
    if (!drag) {
      if (laid[d.id]) lift(d.id)
      else setPicked((v) => (v === d.id ? null : d.id))
      return playSound('tap')
    }
    setDrag(null)
    if (drag.over >= 0) return put(d.id, drag.over)
    lift(d.id)
    // dropped on the rack: slot it in where you let go
    const r = rackBox.current!.getBoundingClientRect()
    if (e.clientY > r.top - 20 && e.clientY < r.bottom + 20) {
      const slot = Math.max(0, Math.min(tiles.length - 1, Math.floor(((e.clientX - r.left) / r.width) * tiles.length)))
      setTiles((ts) => {
        const rest = ts.filter((t) => t.id !== d.id)
        rest.splice(slot, 0, ts.find((t) => t.id === d.id)!)
        return rest
      })
    }
  }
  const grab = { onPointerMove: onMove, onPointerUp: onUp, onPointerCancel: () => ((down.current = null), setDrag(null)) }

  const last = view.events.find((e) => e.k === 'place')
  const cloth = { p, last: last?.k === 'place' ? last.at : [], atSpot, laid, drag, picked, put, onDown, grab, boardBox, bad: bad.length > 0 }
  const dragged = drag && tiles.find((t) => t.id === drag.id)
  const busy = placed.length > 0

  return (
    <>
      <TableLayout
        opponents={p.opponents}
        over={p.over}
        dock={
          <div className="word-dock">
            {p.cover && <div className="rack-cover">{p.cover}</div>}
            <div className="rack" ref={rackBox} style={{ visibility: p.cover ? 'hidden' : undefined }}>
              {tiles.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className={`rack-tile${picked === t.id ? ' is-picked' : ''}${laid[t.id] || drag?.id === t.id ? ' is-out' : ''}`}
                  disabled={!!laid[t.id]}
                  data-silent
                  aria-label={t.l === BLANK ? 'Blank' : t.l}
                  aria-pressed={picked === t.id}
                  onPointerDown={onDown(t.id)}
                  onClick={(e) => e.detail === 0 && setPicked(picked === t.id ? null : t.id)}
                  {...grab}
                >
                  <Patch l={t.l} />
                </button>
              ))}
            </div>
            <div className="word-btns">
              <button type="button" className="btn dock-btn" disabled={!!p.cover} onClick={() => (busy ? setLaid({}) : setTiles((ts) => shuffle(ts, Math.random)))}>
                {busy ? 'Recall' : 'Shuffle'}
              </button>
              <button type="button" className="btn dock-btn" disabled={!canAct} onClick={() => (setLaid({}), setSwapping([]))}>
                Swap
              </button>
              <button type="button" className={`btn dock-btn is-play${good && canAct ? ' is-primary' : ''}`} disabled={!canAct || !busy} onClick={submit}>
                {play && typeof play !== 'string' ? `Play · ${play.score}` : 'Play'}
              </button>
              <span className="bag" aria-label={`${view.bag} letters left in the bag`}>
                {view.bag} left
              </span>
            </div>
          </div>
        }
      >
        {(size) => <Cloth {...cloth} size={size} />}
      </TableLayout>
      {drag && dragged && (
        <span className="ghost" style={{ transform: `translate(${drag.x}px, ${drag.y}px) translate(-50%, -50%)` }}>
          <Patch l={laid[drag.id]?.l ?? dragged.l} blank={dragged.l === BLANK} />
        </span>
      )}
      {naming && (
        <Sheet title="Which letter?" onClose={() => setNaming(null)}>
          <div className="letters">
            {ALPHABET.map((l) => (
              <button
                key={l}
                type="button"
                aria-label={l}
                onClick={() => {
                  setLaid((old) => ({ ...old, [naming.id]: { i: naming.i, l } }))
                  setNaming(null)
                }}
              >
                <Patch l={l} blank />
              </button>
            ))}
          </div>
        </Sheet>
      )}
      {swapping && (
        <Sheet title="Swap letters" onClose={() => setSwapping(null)}>
          <p className="sheet-text">{view.bag >= RACK ? 'Pick the ones to put back. It uses your turn.' : 'Too few letters left in the bag to swap.'}</p>
          {view.bag >= RACK && (
            <div className="letters is-rack">
              {tiles.map((t) => {
                const on = swapping.includes(t.id)
                return (
                  <button key={t.id} type="button" className={on ? 'is-on' : ''} aria-pressed={on} aria-label={t.l === BLANK ? 'Blank' : t.l} onClick={() => setSwapping(on ? swapping.filter((x) => x !== t.id) : [...swapping, t.id])}>
                    <Patch l={t.l} />
                  </button>
                )
              })}
            </div>
          )}
          <div className="btn-row">
            <button type="button" className="btn" onClick={() => act({ t: 'pass' })}>
              Pass turn
            </button>
            {view.bag >= RACK && (
              <button type="button" className="btn is-primary" disabled={!swapping.length} onClick={() => act({ t: 'swap', letters: tiles.filter((t) => swapping.includes(t.id)).map((t) => t.l) })}>
                {swapping.length ? `Swap ${swapping.length}` : 'Swap'}
              </button>
            )}
          </div>
        </Sheet>
      )}
    </>
  )
}

interface ClothProps {
  p: Props
  size: Size
  last: number[]
  atSpot: Map<number, Tile>
  laid: Record<number, Spot>
  drag: { id: number; over: number } | null
  picked: number | null
  bad: boolean
  put: (id: number, i: number) => void
  onDown: (id: number) => (e: PointerEvent) => void
  grab: object
  boardBox: React.RefObject<HTMLDivElement | null>
}

function Cloth({ p, size, last, atSpot, laid, drag, picked, bad, put, onDown, grab, boardBox }: ClothProps) {
  const l = useMemo(() => fitCloth(size.w, size.h), [size])
  const canvas = useCanvas(l.outer, l.outer, p.theme, (ctx) => drawWordBoard(ctx, l, p.theme))
  return (
    <div className="board" style={{ width: l.outer, height: l.outer }}>
      <canvas ref={canvas} aria-hidden />
      <div ref={boardBox} className="words" style={{ inset: l.hem, fontSize: l.cell }}>
        {p.view.board.map((tile, i) => {
          const mine = atSpot.get(i)
          const where = `row ${Math.floor(i / N) + 1}, column ${(i % N) + 1}`
          if (tile)
            return (
              <span key={i} role="img" className={`cell${last.includes(i) ? ' is-new' : ''}`} aria-label={`${tile.l}, ${where}`}>
                <Patch l={tile.l} blank={tile.blank} />
              </span>
            )
          if (mine)
            return (
              <button key={i} type="button" className={`cell is-mine${bad ? ' is-bad' : ''}${drag?.id === mine.id ? ' is-out' : ''}${drag?.over === i ? ' is-over' : ''}`} aria-label={`${laid[mine.id].l}, take back`} data-silent data-i={i} onPointerDown={onDown(mine.id)} {...grab}>
                <Patch l={laid[mine.id].l} blank={mine.l === BLANK} />
              </button>
            )
          return <button key={i} type="button" className={`cell${drag?.over === i ? ' is-over' : ''}`} tabIndex={picked === null ? -1 : 0} data-silent data-i={i} aria-label={where} onClick={() => picked !== null && put(picked, i)} />
        })}
      </div>
    </div>
  )
}
