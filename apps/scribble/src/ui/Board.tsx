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

/** The square the next letter goes to, and which way the word runs. */
interface Cursor {
  i: number
  step: 1 | typeof N // across or down
}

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
  const [cursor, setCursor] = useState<Cursor | null>(null)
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
    setCursor((c) => (c && view.board[c.i] ? null : c))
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
  const free = (i: number) => !view.board[i] && !atSpot.has(i)
  const taken = (i: number) => i >= 0 && i < N * N && !free(i)

  /** Tapping a square starts a word there; tapping it again turns the word. */
  const point = (i: number) => {
    playSound('tap')
    setCursor((c) => {
      if (c?.i === i) return { i, step: c.step === 1 ? N : 1 }
      const col = i % N
      const beside = (col > 0 && taken(i - 1)) || (col < N - 1 && taken(i + 1))
      const above = taken(i - N) || taken(i + N)
      return { i, step: above && !beside ? N : beside ? 1 : (c?.step ?? 1) }
    })
  }
  const after = ({ i, step }: Cursor): Cursor | null => {
    for (let k = i + step; k < N * N && (step === N || k % N > 0); k += step) if (free(k)) return { i: k, step }
    return null
  }
  /** A letter tapped in the rack: straight to the marked square, or held until a square is tapped. */
  const tapLetter = (id: number) => {
    if (!cursor || !free(cursor.i)) return setPicked((v) => (v === id ? null : id))
    put(id, cursor.i)
    setCursor(after(cursor))
  }
  const takeBack = (id: number) => {
    if (cursor || Object.keys(laid).length > 1) setCursor((c) => ({ i: laid[id].i, step: c?.step ?? 1 }))
    lift(id)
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
  // a finger hides what it holds, so the letter goes well above it
  const LIFT = 46
  /** The nearest square letter `id` can go to, within reach. It holds on to `prev`, so a shaky finger doesn't flicker. */
  const snap = (id: number, x: number, y: number, prev: number) => {
    const r = boardBox.current!.getBoundingClientRect()
    const cx = ((x - r.left) / r.width) * N - 0.5
    const cy = ((y - r.top) / r.height) * N - 0.5
    const far = (i: number) => Math.hypot((i % N) - cx, Math.floor(i / N) - cy)
    if (prev >= 0 && far(prev) < 0.65) return prev
    let best = -1
    for (let i = 0; i < N * N; i++) if ((free(i) || laid[id]?.i === i) && far(i) < (best < 0 ? 1.3 : far(best))) best = i
    return best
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
    // well inside the rack means the rack
    const home = e.clientY > rackBox.current!.getBoundingClientRect().top + 30
    setDrag((was) => ({ id: d.id, x: e.clientX, y, over: home ? -1 : snap(d.id, e.clientX, y, was?.over ?? -1) }))
  }
  const onUp = (e: PointerEvent) => {
    const d = down.current
    down.current = null
    if (!d) return
    if (!drag) {
      playSound('tap')
      return laid[d.id] ? takeBack(d.id) : tapLetter(d.id)
    }
    setDrag(null)
    if (drag.over >= 0) {
      setCursor(null)
      return put(d.id, drag.over)
    }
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
  const cloth = { p, last: last?.k === 'place' ? last.at : [], atSpot, laid, drag, letter: drag ? (laid[drag.id]?.l ?? tiles.find((t) => t.id === drag.id)?.l ?? '') : '', picked, cursor, put, point, onDown, grab, boardBox, bad: bad.length > 0 }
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
                  onClick={(e) => e.detail === 0 && tapLetter(t.id)}
                  {...grab}
                >
                  <Patch l={t.l} />
                </button>
              ))}
            </div>
            <div className="word-btns">
              <button type="button" className="btn dock-btn" disabled={!!p.cover} onClick={() => (busy ? (setLaid({}), setCursor(null)) : setTiles((ts) => shuffle(ts, Math.random)))}>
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
      {drag && dragged && drag.over < 0 && (
        <span className="ghost" style={{ transform: `translate(${drag.x}px, ${drag.y}px) translate(-50%, -50%)` }}>
          <Patch l={laid[drag.id]?.l ?? dragged.l} blank={dragged.l === BLANK} />
        </span>
      )}
      {naming && (
        <Sheet title="Which letter?" onClose={() => (setNaming(null), setCursor((c) => c && { ...c, i: naming.i }))}>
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
  letter: string // the one being dragged
  picked: number | null
  cursor: Cursor | null
  point: (i: number) => void
  bad: boolean
  put: (id: number, i: number) => void
  onDown: (id: number) => (e: PointerEvent) => void
  grab: object
  boardBox: React.RefObject<HTMLDivElement | null>
}

function Cloth({ p, size, last, atSpot, laid, drag, letter, picked, cursor, bad, put, point, onDown, grab, boardBox }: ClothProps) {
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
              <button key={i} type="button" className={`cell is-mine${bad ? ' is-bad' : ''}${drag?.id === mine.id ? ' is-out' : ''}`} aria-label={`${laid[mine.id].l}, take back`} data-silent data-i={i} onPointerDown={onDown(mine.id)} {...grab}>
                <Patch l={laid[mine.id].l} blank={mine.l === BLANK} />
              </button>
            )
          const here = cursor?.i === i
          return (
            <button
              key={i}
              type="button"
              className={`cell${drag?.over === i ? ' is-over' : ''}${here ? ` is-cursor${cursor.step === N ? ' is-down' : ''}` : ''}`}
              tabIndex={picked === null && !here ? -1 : 0}
              data-silent
              data-i={i}
              aria-label={here ? `${where}, next letter goes here, ${cursor.step === N ? 'down' : 'across'}` : where}
              onClick={() => (picked !== null ? put(picked, i) : point(i))}
            >
              {drag?.over === i && <Patch l={letter} />}
            </button>
          )
        })}
      </div>
    </div>
  )
}
