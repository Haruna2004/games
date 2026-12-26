import { useEffect, useMemo, useState } from 'react'
import { fitSquare } from '@kit/render/board'
import { getPieceSprite } from '@kit/render/buttons'
import { haptic } from '@kit/lib/sound'
import type { BoardProps } from '@kit/table/def'
import { DieDock } from '@kit/table/Die'
import { TableLayout, type Size } from '@kit/table/TableLayout'
import { useCanvas } from '@kit/table/useCanvas'
import { BASE, movable, usable, type Action, type View } from '../../shared/game'
import { cellOf, drawLudoBoard } from '../render/board'
import { useSteps } from './steps'
import './Board.css'

type Props = BoardProps<Action, View>

export function Board(p: Props) {
  return <Game key={p.gameKey} {...p} />
}

function Game(p: Props) {
  const { view, canAct, act, me } = p
  const { pieces, rolling, busy } = useSteps(view)
  const canRoll = canAct && !view.dice.length && !busy
  // one die at a time: the bigger one unless you tap the other
  const [want, setWant] = useState<number | null>(null)
  useEffect(() => setWant(null), [view.ply])
  const dice = canAct && !rolling ? usable(view, view.turn) : []
  const die = want !== null && dice.includes(want) ? want : (dice[0] ?? null)
  const choices = die === null ? [] : movable(view, view.turn, die)
  const spent = view.dice.length === 1 ? (view.shown[0] === view.dice[0] ? 1 : 0) : -1
  const whose = view.corner[view.turn] ?? 0
  const again = view.events.some((e) => (e.k === 'move' || e.k === 'stuck') && e.seat === view.turn)
  const hint = view.result || p.over ? '' : canRoll ? (again ? 'Double six! Roll again' : 'Tap to roll') : dice.length > 1 ? 'Pick a piece, or swap dice' : choices.length ? 'Pick a piece' : ''

  return (
    <TableLayout
      opponents={p.opponents}
      over={p.over || p.cover}
      dock={
        <DieDock
          faces={view.shown}
          tone={whose}
          ready={canRoll}
          rolling={rolling}
          hint={hint}
          ply={view.ply}
          onRoll={() => act({ t: 'roll' })}
          used={(i) => i === spent}
          picked={die === null ? null : spent >= 0 ? 1 - spent : view.shown.indexOf(die)}
          onPick={dice.length > 1 ? (i) => setWant(view.shown[i]) : undefined}
        />
      }
    >
      {(size) => <Cloth {...p} size={size} pieces={pieces} choices={choices} die={die} spin={me === null ? 0 : (4 - view.corner[me]) % 4} />}
    </TableLayout>
  )
}

function Cloth({ view, theme, act, size, pieces, choices, die, spin, nameOf }: Props & { size: Size; pieces: number[][]; choices: number[]; die: number | null; spin: number }) {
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
                if (die !== null) act({ t: 'move', p: i, d: die })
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
