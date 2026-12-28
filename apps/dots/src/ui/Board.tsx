import { useMemo } from 'react'
import { fitSquare } from '@kit/render/board'
import type { BoardProps } from '@kit/table/def'
import { TableLayout, type Size } from '@kit/table/TableLayout'
import { useCanvas } from '@kit/table/useCanvas'
import { N, lineAt, type Action, type View } from '../../shared/game'
import { EDGE, boxSprite, drawCloth, lineSprite } from '../render/art'
import './Board.css'

type Props = BoardProps<Action, View>

export function Board(p: Props) {
  return (
    <TableLayout opponents={p.opponents} over={p.over || p.cover}>
      {(size) => <Cloth key={p.gameKey} {...p} size={size} />}
    </TableLayout>
  )
}

function Cloth({ view, theme, canAct, act, nameOf, size }: Props & { size: Size }) {
  const l = useMemo(() => fitSquare(size.w, size.h, 540), [size])
  const s = l.size / (N + EDGE * 2)
  const canvas = useCanvas(l.width, l.height, theme, (ctx) => drawCloth(ctx, l, theme))
  const at = (n: number) => (EDGE + n) * s
  return (
    <div className="board" style={{ width: l.width, height: l.height }}>
      <canvas ref={canvas} aria-hidden />
      <div className={`dots${canAct ? ' is-live' : ''}`} style={{ left: l.x, top: l.y, width: l.size, height: l.size }}>
        {view.boxes.map((seat, b) =>
          seat === null ? null : (
            <img key={`b${b}`} className="dots-box" src={boxSprite(seat, theme, s)} style={{ left: at(b % N), top: at(Math.floor(b / N)), width: s, height: s }} alt={`Box for ${nameOf(seat)}`} draggable={false} />
          ),
        )}
        {view.lines.map((seat, i) => {
          const { r, c, flat } = lineAt(i)
          const kind = flat ? 'h' : 'v'
          const place = { left: at(c) - (flat ? 0 : s / 2), top: at(r) - (flat ? s / 2 : 0), width: s, height: s }
          if (seat !== null) return <img key={i} className={`dots-line is-${kind}${view.last === i ? ' is-last' : ''}`} src={lineSprite(`${kind}${seat}`, theme, s)} style={place} alt="" draggable={false} />
          // a diamond round each line: together they tile the cloth, so a tap always finds the nearest one
          return (
            <button key={i} type="button" className="dots-gap" data-i={i} data-silent disabled={!canAct} style={place} aria-label={`${flat ? 'Across' : 'Down'}, row ${r + 1}, column ${c + 1}`} onClick={() => act({ t: 'line', i })}>
              {canAct && <img src={lineSprite(`${kind}${view.turn}`, theme, s)} alt="" draggable={false} />}
            </button>
          )
        })}
      </div>
    </div>
  )
}
