import { useMemo } from 'react'
import { haptic, playSound } from '@kit/lib/sound'
import { getPieceSprite } from '@kit/render/buttons'
import type { Box } from '@kit/render/hoop'
import type { Theme } from '@kit/render/palette'
import type { BoardProps } from '@kit/table/def'
import { TableLayout, type Size } from '@kit/table/TableLayout'
import { useCanvas } from '@kit/table/useCanvas'
import { movesOf, ownerOf, type Action, type View } from '../../shared/game'
import { drawBoard, layout } from '../render/art'
import { useSteps } from './steps'
import './Board.css'

type Props = BoardProps<Action, View>

export function Board(p: Props) {
  return (
    <TableLayout opponents={p.opponents} over={p.over || p.cover}>
      {(size) => <Pockets key={p.gameKey} {...p} size={size} />}
    </TableLayout>
  )
}

const place = (b: Box) => ({ left: b.x, top: b.y, width: b.w, height: b.h })

/** Seeds resting in a pocket, heaped from the bottom up. */
function Heap({ n, box, seed, theme, salt }: { n: number; box: Box; seed: number; theme: Theme; salt: number }) {
  const size = Math.min(seed, Math.sqrt((box.w * 0.82 * box.h * 0.66) / Math.max(1, n)) * 0.98)
  const row = Math.max(1, Math.floor((box.w * 0.84) / (size * 0.94)))
  const dpr = Math.min(3, window.devicePixelRatio || 1)
  const base = Math.max(12, Math.ceil(seed)) // one drawing, scaled down when it's crowded
  return Array.from({ length: n }, (_, k) => {
    const line = Math.floor(k / row)
    const inRow = Math.min(row, n - line * row)
    const odd = Math.sin((k + 1) * 12.9 + salt * 7.7)
    const x = box.w / 2 + (k % row - (inRow - 1) / 2) * size * 0.94 + odd * size * 0.07
    const y = box.h - Math.min(box.w, box.h) * 0.13 - size * 0.56 - line * size * 0.86 + Math.cos((k + 1) * 7.1 + salt) * size * 0.06
    return <img key={k} className="seed" src={getPieceSprite((k * 7 + salt * 3) % 4, theme, base, dpr)} style={{ left: x - size / 2, top: y - size / 2, width: size, height: size }} alt="" draggable={false} />
  })
}

function Pockets({ view, theme, me, canAct, act, nameOf, size }: Props & { size: Size }) {
  const near = me ?? 0
  const l = useMemo(() => layout(size.w, size.h), [size])
  const canvas = useCanvas(l.width, l.height, `${theme}${near}`, (ctx) => drawBoard(ctx, l, theme, near))
  const f = useSteps(view, (n) => playSound('drop', { rate: 1.05 + (n % 6) * 0.05, volume: 0.5 }), () => (haptic(18), playSound('snip')))
  const live = canAct && !f.busy
  const moves = live ? movesOf(view.pits, view.turn) : []
  return (
    <div className="board ayo" style={{ width: l.width, height: l.height }}>
      <canvas ref={canvas} aria-hidden />
      {l.stores.map((b, side) => {
        const seat = side ? 1 - near : near
        const n = f.stores[seat]
        return (
          <div key={side} className="ayo-store" style={place(b)} role="img" aria-label={`${nameOf(seat)}: ${n} won`}>
            <Heap n={Math.min(n, 48)} box={{ ...b, w: b.w - 56 }} seed={l.seed * 0.85} theme={theme} salt={side} />
            <strong>{n}</strong>
          </div>
        )
      })}
      {l.pits.map((b, at) => {
        const i = (at + near * 6) % 12
        const n = f.pits[i]
        const open = moves.includes(i)
        return (
          <button
            key={i}
            type="button"
            data-i={i}
            data-silent
            className={`ayo-pit${at < 6 ? ' is-near' : ' is-far'}${open ? ' is-open' : ''}${f.drop === i ? ' is-drop' : ''}${f.taking.includes(i) ? ' is-taking' : ''}${view.last?.from === i ? ' is-from' : ''}`}
            style={place(b)}
            disabled={!open}
            aria-label={`${nameOf(ownerOf(i))}, pocket ${(i % 6) + 1}: ${n} ${n === 1 ? 'seed' : 'seeds'}`}
            onClick={() => (haptic(10), act({ t: 'sow', i }))}
          >
            <Heap n={n} box={b} seed={l.seed} theme={theme} salt={i} />
            <span className="ayo-n">{n}</span>
          </button>
        )
      })}
    </div>
  )
}
