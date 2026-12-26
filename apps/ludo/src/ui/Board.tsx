import { useEffect, useMemo, useState } from 'react'
import { fitSquare } from '@kit/render/board'
import { getPieceSprite } from '@kit/render/buttons'
import { haptic, playSound } from '@kit/lib/sound'
import type { BoardProps } from '@kit/table/def'
import { TableLayout, type Size } from '@kit/table/TableLayout'
import { useCanvas } from '@kit/table/useCanvas'
import { BASE, movable, type Action, type View } from '../../shared/game'
import { cellOf, drawLudoBoard } from '../render/board'
import { useSteps } from './steps'
import './Board.css'

type Props = BoardProps<Action, View>
const PIPS = [[], [4], [2, 6], [2, 4, 6], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]]

export function Board(p: Props) {
  return <Game key={p.gameKey} {...p} />
}

function Game(p: Props) {
  const { view, canAct, act, me } = p
  const { pieces, rolling } = useSteps(view)
  const [asked, setAsked] = useState(false) // tapped, waiting for the room to throw it
  useEffect(() => setAsked(false), [view.ply])
  useEffect(() => {
    if (!asked) return
    const t = setTimeout(() => setAsked(false), 3000) // it never answered
    return () => clearTimeout(t)
  }, [asked])

  const canRoll = canAct && view.die === null && !rolling
  const choices = canAct && !rolling ? movable(view, view.turn) : []
  const whose = view.corner[view.turn] ?? 0
  const roll = () => {
    if (!canRoll || asked) return
    setAsked(true)
    playSound('tap')
    haptic(12)
    act({ t: 'roll' })
  }
  const last = view.events.at(-1)
  const hint = view.result || p.over ? '' : canRoll ? (view.sixes || (last && last.k !== 'stuck' && last.k !== 'three' && last.k !== 'out' && last.seat === view.turn) || last?.k === 'hit' ? 'Roll again' : 'Tap to roll') : choices.length > 1 ? 'Pick a piece' : ''

  return (
    <TableLayout
      opponents={p.opponents}
      over={p.over || p.cover}
      dock={
        <div className="ludo-dock">
          <button type="button" className={`die is-c${whose}${canRoll ? ' is-ready' : ''}${rolling || asked ? ' is-rolling' : ''}`} onClick={roll} disabled={!canRoll} aria-label={canRoll ? 'Roll the die' : `Die: ${view.shown}`} data-silent>
            {Array.from({ length: 9 }, (_, i) => (
              <span key={i} className={PIPS[view.shown].includes(i) ? 'pip' : undefined} />
            ))}
          </button>
          <span className="ludo-hint" role="status">
            {hint}
          </span>
        </div>
      }
    >
      {(size) => <Cloth {...p} size={size} pieces={pieces} choices={choices} spin={me === null ? 0 : (4 - view.corner[me]) % 4} />}
    </TableLayout>
  )
}

function Cloth({ view, theme, act, size, pieces, choices, spin, nameOf }: Props & { size: Size; pieces: number[][]; choices: number[]; spin: number }) {
  const l = useMemo(() => fitSquare(size.w, size.h), [size])
  const s = l.size / 15
  const canvas = useCanvas(l.width, l.height, `${theme}${spin}`, (ctx) => drawLudoBoard(ctx, l, theme, spin))
  const dpr = Math.min(3, window.devicePixelRatio || 1)

  // pieces sharing a square huddle together
  const spots = new Map<string, string[]>()
  const all = pieces.flatMap((row, seat) =>
    view.active[seat] || row.some((at) => at !== BASE)
      ? row.map((at, i) => {
          const corner = (view.corner[seat] + spin) % 4
          const [c, r] = cellOf(corner, at, i)
          const key = `${c},${r}`
          const id = `${seat}-${i}`
          spots.set(key, [...(spots.get(key) ?? []), id])
          return { id, seat, i, at, c, r, key }
        })
      : [],
  )
  return (
    <div className="board" style={{ width: l.width, height: l.height }}>
      <canvas ref={canvas} aria-hidden />
      <div className="ludo" style={{ left: l.x, top: l.y, width: l.size, height: l.size }}>
        {all.map(({ id, seat, i, at, c, r, key }) => {
          const mates = spots.get(key)!
          const n = mates.length
          const k = mates.indexOf(id)
          const a = (k / n) * Math.PI * 2 - Math.PI / 4
          const off = n > 1 ? 0.2 : 0
          const can = seat === view.turn && choices.includes(i)
          const d = s * (at === BASE ? 1.24 : n > 1 ? 0.86 : 1.12)
          const x = (c + 0.5 + Math.cos(a) * off) * s - d / 2
          const y = (r + 0.5 + Math.sin(a) * off) * s - d / 2
          return (
            <button
              key={id}
              type="button"
              className={`token${can ? ' can-move' : ''}`}
              style={{ width: d, height: d, transform: `translate(${x}px, ${y}px)`, zIndex: can ? 20 + k : 2 + k }}
              disabled={!can}
              tabIndex={can ? 0 : -1}
              data-silent
              data-token={id}
              aria-label={`${nameOf(seat)}, piece ${i + 1}${can ? ', move it' : ''}`}
              onClick={() => {
                haptic(12)
                act({ t: 'move', p: i })
              }}
            >
              <img src={getPieceSprite(view.corner[seat], theme, Math.round(s * 1.24), dpr)} alt="" draggable={false} />
            </button>
          )
        })}
      </div>
    </div>
  )
}
