import { useEffect, useMemo, useState } from 'react'
import type { BoardProps } from '@kit/table/def'
import { DrawResign } from '@kit/table/DrawResign'
import { Squares } from '@kit/table/Squares'
import { TableLayout, type Size } from '@kit/table/TableLayout'
import { from, legalMoves, promo, to } from '../../shared/engine'
import { checked, kingSquare, sideOf, type Action, type View } from '../../shared/game'
import { drawChessBoard } from '../render/board'
import { manSprite } from '../render/men'
import { taken } from './taken'
import './Board.css'

type Props = BoardProps<Action, View>
const NAMES = ['', 'pawn', 'knight', 'bishop', 'rook', 'queen', 'king']

export function Board(p: Props) {
  const { view, me, online, act } = p
  const mySide = me === null ? 1 : sideOf(view, me)
  const live = online && view.active[me ?? 0] && !view.result && !p.over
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
          {live && <DrawResign offered={view.offer !== null && view.offer !== me} waiting={view.offer === me} ply={view.ply} onDraw={() => act({ t: 'draw' })} onResign={() => act({ t: 'resign' })} />}
        </div>
      }
    >
      {(size) => <Men key={p.gameKey} {...p} size={size} flipped={mySide === -1} />}
    </TableLayout>
  )
}

function Men({ view, theme, canAct, act, size, flipped }: Props & { size: Size; flipped: boolean }) {
  const moves = useMemo(() => (canAct ? legalMoves(view.pos) : []), [canAct, view.pos])
  const pairs = useMemo(() => moves.map((m) => [from(m), to(m)] as const), [moves])
  const [choose, setChoose] = useState<number[] | null>(null) // which piece a pawn becomes
  useEffect(() => setChoose(null), [view.ply, canAct])
  const onMove = (a: number, z: number) => {
    const options = moves.filter((m) => from(m) === a && to(m) === z)
    if (options.length > 1) setChoose(options)
    else act({ t: 'move', m: options[0] })
  }
  return (
    <Squares
      size={size}
      theme={theme}
      flipped={flipped}
      board={view.pos.board}
      ply={view.ply}
      live={canAct && !choose}
      moves={pairs}
      onMove={onMove}
      draw={(ctx, l) => drawChessBoard(ctx, l, theme, flipped)}
      sprite={(piece, s) => manSprite(piece, theme, s)}
      describe={(v) => `${v > 0 ? 'white' : 'black'} ${NAMES[Math.abs(v)]}`}
      last={view.last === null ? [] : [from(view.last), to(view.last)]}
      alarm={checked(view.pos) ? kingSquare(view.pos.board, view.pos.side) : -1}
    >
      {choose && (
        <div className="promo-wrap" onPointerDown={(e) => e.target === e.currentTarget && setChoose(null)}>
          <div className="promo linen-panel" role="dialog" aria-label="Promote to">
            {choose.map((m) => (
              <button key={m} type="button" aria-label={NAMES[promo(m)]} onClick={() => act({ t: 'move', m })}>
                <img src={manSprite(promo(m) * view.pos.side, theme, 56)} width={56} height={56} alt="" />
              </button>
            ))}
          </div>
        </div>
      )}
    </Squares>
  )
}
