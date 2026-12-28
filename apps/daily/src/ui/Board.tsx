import { useEffect, useMemo, useRef, useState } from 'react'
import { useFont } from '@kit/lib/fonts'
import { haptic, playSound } from '@kit/lib/sound'
import type { BoardProps } from '@kit/table/def'
import { TableLayout, type Size } from '@kit/table/TableLayout'
import { LENGTH, TRIES, letters, marks, today, type Action, type View } from '../../shared/game'
import { known } from '../dictionary'
import { emptySprite, tileSprite } from '../render/art'
import { Keys } from '@kit/ui/Keys'
import './Board.css'

type Props = BoardProps<Action, View>
const WORDS = { right: 'right place', near: 'in the word', miss: 'not in the word' }

export function Board(p: Props) {
  const { view, canAct, act, toast, restart } = p
  const [typed, setTyped] = useState('')
  const [shake, setShake] = useState(0)
  const on = canAct && !view.result
  const press = (k: string) => {
    if (!on) return
    haptic(6)
    if (k === '-') return setTyped((t) => t.slice(0, -1))
    if (k !== '+') return setTyped((t) => (t + k).slice(0, LENGTH))
    if (typed.length < LENGTH || !known(typed)) {
      toast(typed.length < LENGTH ? 'Not enough letters' : 'Not in the word list')
      playSound('undo')
      return setShake((n) => n + 1)
    }
    act({ t: 'guess', word: typed })
    setTyped('')
  }
  useEffect(() => {
    // left open overnight: a new day, a new word
    const back = () => document.visibilityState === 'visible' && view.day !== today() && restart()
    document.addEventListener('visibilitychange', back)
    return () => document.removeEventListener('visibilitychange', back)
  }, [view.day])
  const tried = useMemo(() => letters(view), [view.guesses, view.word])
  return (
    <TableLayout
      opponents={p.opponents}
      over={p.over || p.cover}
      dock={
        <Keys disabled={!on} onKey={press} state={(k) => (tried[k] ? { cls: tried[k], says: WORDS[tried[k]] } : null)} />
      }
    >
      {(size) => <Grid {...p} size={size} typed={typed} shake={shake} />}
    </TableLayout>
  )
}

function Grid({ view, theme, size, typed, shake }: Props & { size: Size; typed: string; shake: number }) {
  const font = useFont()
  const s = Math.floor(Math.min(size.w / LENGTH, size.h / TRIES, 76))
  const tile = s - Math.max(4, Math.round(s * 0.09))
  const before = useRef(view.guesses.length) // only words sewn while you watch turn over
  return (
    <div className="daily" style={{ gap: s - tile }}>
      {Array.from({ length: TRIES }, (_, r) => {
        const guess = view.guesses[r]
        const row = guess ?? (r === view.guesses.length ? typed : '')
        const m = guess ? marks(view.word, guess) : null
        const fresh = !!guess && r >= before.current
        return (
          <div key={r === view.guesses.length ? `now${shake}` : r} className={`daily-row${!guess && shake && r === view.guesses.length ? ' is-no' : ''}${fresh ? ' is-fresh' : ''}`} style={{ gap: s - tile }}>
            {Array.from({ length: LENGTH }, (_, i) => (
              <span key={i} className={`daily-cell${row[i] ? ' is-on' : ''}`} style={{ width: tile, height: tile, animationDelay: fresh ? `${i * 0.13}s` : undefined }} role="img" aria-label={row[i] ? `${row[i]}${m ? `, ${WORDS[m[i]]}` : ''}` : 'Empty'} data-mark={m?.[i]}>
                <img src={row[i] && font ? tileSprite(row[i] + (m?.[i] ?? 'typed'), theme, tile) : emptySprite('empty', theme, tile)} alt="" draggable={false} />
              </span>
            ))}
          </div>
        )
      })}
    </div>
  )
}
