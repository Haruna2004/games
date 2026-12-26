import { useMemo } from 'react'
import { fitSquare } from '@kit/render/board'
import { getPieceSprite } from '@kit/render/buttons'
import type { BoardProps } from '@kit/table/def'
import { DieDock } from '@kit/table/Die'
import { TableLayout, type Size } from '@kit/table/TableLayout'
import { useCanvas } from '@kit/table/useCanvas'
import type { Action, View } from '../../shared/game'
import { cellOf, drawSnakesBoard } from '../render/board'
import { useSteps } from './steps'
import './Board.css'

type Props = BoardProps<Action, View>

export function Board(p: Props) {
  return <Game key={p.gameKey} {...p} />
}

function Game(p: Props) {
  const { view, canAct, act } = p
  const { at, rolling, riding, busy } = useSteps(view)
  const ready = canAct && !busy
  const again = view.events[0]?.k === 'roll' && view.events[0].seat === view.turn
  return (
    <TableLayout
      opponents={p.opponents}
      over={p.over || p.cover}
      dock={<DieDock faces={[view.shown]} tone={rolling && view.events[0]?.k === 'roll' ? view.events[0].seat : view.turn} ready={ready} rolling={rolling} hint={!ready || view.result || p.over ? '' : again ? 'A six! Roll again' : 'Tap to roll'} ply={view.ply} onRoll={() => act({ t: 'roll' })} />}
    >
      {(size) => <Cloth {...p} size={size} at={at} riding={riding} turn={busy ? null : view.turn} />}
    </TableLayout>
  )
}

function Cloth({ view, theme, size, at, riding, turn, nameOf }: Props & { size: Size; at: number[]; riding: number | null; turn: number | null }) {
  const l = useMemo(() => fitSquare(size.w, size.h), [size])
  const s = l.size / 10
  const canvas = useCanvas(l.width, l.height, theme, (ctx) => drawSnakesBoard(ctx, l, theme))
  const dpr = Math.min(3, window.devicePixelRatio || 1)
  const seats = at.flatMap((_, i) => (view.active[i] ? [i] : []))
  return (
    <div className="board" style={{ width: l.width, height: l.height }}>
      <canvas ref={canvas} aria-hidden />
      <div className="snakes" style={{ left: l.x, top: l.y, width: l.size, height: l.size }}>
        {seats.map((seat) => {
          const [c, r] = cellOf(at[seat])
          const mates = seats.filter((o) => at[o] === at[seat])
          const n = mates.length
          const a = (mates.indexOf(seat) / n) * Math.PI * 2 - Math.PI * 0.75
          const d = s * (n > 1 ? 0.62 : 0.84)
          const off = n > 1 ? 0.23 : 0
          const x = (c + 0.5 + Math.cos(a) * off) * s - d / 2
          const y = (r + 0.52 + Math.sin(a) * off) * s - d / 2
          return (
            <span key={seat} className={`pawn${seat === riding ? ' is-riding' : ''}${seat === turn && !view.result ? ' is-turn' : ''}`} style={{ width: d, height: d, transform: `translate(${x}px, ${y}px)`, zIndex: seat === turn ? 5 : 2 }} data-at={at[seat]} role="img" aria-label={`${nameOf(seat)}: square ${at[seat]}`}>
              <img src={getPieceSprite(seat, theme, Math.round(s), dpr)} alt="" draggable={false} />
            </span>
          )
        })}
      </div>
    </div>
  )
}
