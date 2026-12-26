import { useMemo } from 'react'
import { fitSquare } from '@kit/render/board'
import { haptic } from '@kit/lib/sound'
import type { BoardProps } from '@kit/table/def'
import { TableLayout, type Size } from '@kit/table/TableLayout'
import { useCanvas } from '@kit/table/useCanvas'
import { isX, winLine, type Action, type View } from '../../shared/game'
import { drawGrid, markSprite } from '../render/art'
import './Board.css'

type Props = BoardProps<Action, View>
const markOf = (v: View, seat: number) => (isX(v, seat) ? 'x' : 'o')

export function Board(p: Props) {
  return (
    <TableLayout opponents={p.opponents} over={p.over || p.cover}>
      {(size) => <Grid key={p.gameKey} {...p} size={size} />}
    </TableLayout>
  )
}

function Grid({ view, theme, canAct, act, size }: Props & { size: Size }) {
  const l = useMemo(() => fitSquare(size.w, size.h, 480), [size])
  const s = l.size / 3
  const canvas = useCanvas(l.width, l.height, theme, (ctx) => drawGrid(ctx, l, theme))
  const won = winLine(view.board)
  const place = { left: l.x, top: l.y, width: l.size, height: l.size }
  return (
    <div className="board" style={{ width: l.width, height: l.height }}>
      <canvas ref={canvas} aria-hidden />
      <div className={`ttt${canAct ? ' is-live' : ''}${won ? ' is-won' : ''}`} style={place}>
        {view.board.map((seat, i) => (
          <button
            key={i}
            type="button"
            data-i={i}
            data-silent
            disabled={!canAct || seat !== null}
            aria-label={`Row ${Math.floor(i / 3) + 1}, column ${(i % 3) + 1}: ${seat === null ? 'empty' : markOf(view, seat).toUpperCase()}`}
            onClick={() => {
              haptic(12)
              act({ t: 'put', i })
            }}
          >
            {seat !== null ? (
              <img className={won && !won.includes(i) ? 'is-faded' : undefined} src={markSprite(markOf(view, seat), theme, s)} alt="" draggable={false} />
            ) : (
              canAct && <img className="ghost" src={markSprite(markOf(view, view.turn), theme, s)} alt="" draggable={false} />
            )}
          </button>
        ))}
      </div>
      {won && <WinThread from={won[0]} to={won[2]} style={place} />}
    </div>
  )
}

/** Gold running stitch through the winning three, sewn from one end. */
function WinThread({ from, to, style }: { from: number; to: number; style: { left: number; top: number; width: number; height: number } }) {
  const at = (i: number) => [(i % 3) + 0.5, Math.floor(i / 3) + 0.5]
  const [[ax, ay], [bx, by]] = [at(from), at(to)]
  const [ex, ey] = [Math.sign(bx - ax) * 0.32, Math.sign(by - ay) * 0.32]
  const line = { x1: ax - ex, y1: ay - ey, x2: bx + ex, y2: by + ey }
  return (
    <svg className="ttt-line" viewBox="0 0 3 3" style={style} aria-hidden>
      <mask id="ttt-sew" maskUnits="userSpaceOnUse" x="0" y="0" width="3" height="3">
        <line {...line} pathLength={1} />
      </mask>
      <g mask="url(#ttt-sew)">
        <line {...line} />
        <line {...line} className="is-shine" />
      </g>
    </svg>
  )
}
