import { useEffect, useMemo, useRef, useState } from 'react'
import { useFont } from '@kit/lib/fonts'
import { haptic, playSound } from '@kit/lib/sound'
import type { BoardProps } from '@kit/table/def'
import { TableLayout, type Size } from '@kit/table/TableLayout'
import { LENGTH, TRIES, letters, marks, today, type Action, type View } from '../../shared/game'
import { known } from '../dictionary'
import { emptySprite, tileSprite } from '../render/art'
import './Board.css'

type Props = BoardProps<Action, View>
const ROWS = ['QWERTYUIOP', 'ASDFGHJKL', '+ZXCVBNM-']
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
  const latest = useRef(press)
  latest.current = press
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('[role=dialog]') || (e.target as HTMLElement).tagName === 'INPUT') return
      const k = e.key === 'Enter' ? '+' : e.key === 'Backspace' ? '-' : /^[a-z]$/i.test(e.key) ? e.key.toUpperCase() : null
      if (!k) return
      e.preventDefault()
      latest.current(k)
    }
    // left open overnight: a new day, a new word
    const back = () => document.visibilityState === 'visible' && view.day !== today() && restart()
    window.addEventListener('keydown', key)
    document.addEventListener('visibilitychange', back)
    return () => {
      window.removeEventListener('keydown', key)
      document.removeEventListener('visibilitychange', back)
    }
  }, [view.day])
  const tried = useMemo(() => letters(view), [view.guesses, view.word])
  return (
    <TableLayout
      opponents={p.opponents}
      over={p.over || p.cover}
      dock={
        <div className="keys" aria-label="Keyboard">
          {ROWS.map((row) => (
            <div key={row} className="keys-row">
              {[...row].map((k) => (
                <button key={k} type="button" className={`key${k === '+' || k === '-' ? ' is-wide' : ''}${tried[k] ? ` is-${tried[k]}` : ''}`} data-k={k} data-silent disabled={!on} aria-label={k === '+' ? 'Enter' : k === '-' ? 'Delete' : `${k}${tried[k] ? `, ${WORDS[tried[k]]}` : ''}`} onClick={(e) => (e.currentTarget.blur(), press(k), playSound('tap', { volume: 0.4 }))}>
                  {k === '+' ? 'Enter' : k === '-' ? <Back /> : k}
                </button>
              ))}
            </div>
          ))}
        </div>
      }
    >
      {(size) => <Grid {...p} size={size} typed={typed} shake={shake} />}
    </TableLayout>
  )
}

const Back = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M9 6h10a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5H9l-5.5-6z" strokeDasharray="3.2 2.2" />
    <path d="m12 9.8 4.4 4.4m0-4.400L12 14.2" />
  </svg>
)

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
