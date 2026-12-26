import { useMemo } from 'react'
import type { BoardProps } from '@kit/table/def'
import { DrawResign } from '@kit/table/DrawResign'
import { Squares } from '@kit/table/Squares'
import { TableLayout } from '@kit/table/TableLayout'
import { hops, isJump, sideOf, type Action, type View } from '../../shared/game'
import { drawCheckersBoard } from '../render/board'
import { manSprite } from '../render/men'
import './Board.css'

export function Board(p: BoardProps<Action, View>) {
  const { view, me, online, act, canAct, theme } = p
  const { board } = view.pos
  const mySide = me === null ? 1 : sideOf(view, me)
  const flipped = mySide === -1
  const playing = online && view.active[me ?? 0] && !view.result && !p.over
  const moves = useMemo(() => (canAct ? hops(view.pos) : []), [canAct, view.pos])
  const left = (side: number) => board.filter((v) => v * side > 0).length
  return (
    <TableLayout
      opponents={p.opponents}
      over={p.over || p.cover}
      dock={
        <div className="checkers-dock">
          <span className="checkers-left" role="img" aria-label={`${left(1)} red and ${left(-1)} gold pieces left`}>
            {[mySide, -mySide].map((s) => [<img key={s} src={manSprite(s, theme, 28)} width={28} height={28} alt="" />, <span key={`n${s}`}>{left(s)}</span>])}
          </span>
          {playing && <DrawResign offered={view.offer !== null && view.offer !== me} waiting={view.offer === me} ply={view.ply} onDraw={() => act({ t: 'draw' })} onResign={() => act({ t: 'resign' })} />}
        </div>
      }
    >
      {(size) => (
        <Squares
          key={p.gameKey}
          size={size}
          theme={theme}
          flipped={flipped}
          board={board}
          ply={view.ply}
          live={canAct}
          moves={moves}
          onMove={(from, to) => act({ t: 'hop', from, to })}
          draw={(ctx, l) => drawCheckersBoard(ctx, l, theme)}
          sprite={(piece, s) => manSprite(piece, theme, s)}
          describe={(v) => `${v > 0 ? 'red' : 'gold'} ${Math.abs(v) === 2 ? 'king' : 'piece'}`}
          last={view.path}
          hint={moves.length && isJump(moves[0]) ? [...new Set(moves.map((m) => m[0]))] : []}
        />
      )}
    </TableLayout>
  )
}
