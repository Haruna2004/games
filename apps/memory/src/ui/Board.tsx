import { useEffect, useMemo, useRef } from 'react'
import { haptic } from '@kit/lib/sound'
import { getPieceSprite } from '@kit/render/buttons'
import type { BoardProps } from '@kit/table/def'
import { TableLayout, type Size } from '@kit/table/TableLayout'
import { CARDS, type Action, type View } from '../../shared/game'
import { NAMES, cardSprite } from '../render/art'
import './Board.css'

type Props = BoardProps<Action, View>

export function Board(p: Props) {
  return (
    <TableLayout opponents={p.opponents} over={p.over || p.cover}>
      {(size) => <Cards key={p.gameKey} {...p} size={size} />}
    </TableLayout>
  )
}

/** The row length that makes the cards biggest. */
function fit({ w, h }: Size) {
  const best = [4, 6, 8].map((cols) => ({ cols, s: Math.min(w / cols, h / (CARDS / cols), 124) })).sort((a, b) => b.s - a.s)[0]
  return { cols: best.cols, s: Math.floor(best.s) }
}

function Cards({ view, theme, canAct, act, nameOf, size }: Props & { size: Size }) {
  const { cols, s } = useMemo(() => fit(size), [size])
  const [gap, card] = [Math.round(s * 0.08), Math.round(s * 0.92)]
  const crowd = view.active.filter(Boolean).length > 1
  const dpr = Math.min(3, window.devicePixelRatio || 1)
  return (
    <div className="memory" style={{ gridTemplateColumns: `repeat(${cols}, ${card}px)`, gridAutoRows: card, gap }}>
      {view.faces.map((face, i) => {
        const owner = view.owner[i]
        const up = face !== null
        const miss = view.open.length === 2 && view.open.includes(i)
        return (
          <button
            key={i}
            type="button"
            data-i={i}
            data-silent
            className={`mem${up ? ' is-up' : ''}${owner !== null ? ' is-found' : ''}${view.got.includes(i) ? ' is-new' : ''}${miss ? ' is-miss' : ''}`}
            disabled={!canAct || owner !== null || (up && view.open.length === 1)}
            aria-label={`Card ${i + 1}: ${up ? NAMES[face] : 'face down'}${owner === null ? '' : `, found by ${nameOf(owner)}`}`}
            onClick={() => (haptic(8), act({ t: 'flip', i }))}
          >
            <span className="mem-in">
              <img className="mem-back" src={cardSprite(-1, theme, card)} alt="" draggable={false} />
              <Face face={face} theme={theme} card={card} />
              {owner !== null && crowd && <img className="mem-owner" src={getPieceSprite(owner, theme, 22, dpr)} width={22} height={22} alt="" draggable={false} />}
            </span>
          </button>
        )
      })}
    </div>
  )
}

/** Keeps its picture while it turns back over. */
function Face({ face, theme, card }: { face: number | null; theme: Props['theme']; card: number }) {
  const kept = useKept(face)
  return kept === null ? null : <img className="mem-face" src={cardSprite(kept, theme, card)} alt="" draggable={false} />
}

function useKept(face: number | null) {
  const last = useRef(face)
  useEffect(() => {
    if (face !== null) last.current = face
  }, [face])
  return face ?? last.current
}
