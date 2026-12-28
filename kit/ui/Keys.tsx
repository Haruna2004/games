// Our own keyboard: it never covers the game, and looks the same on every phone. A real one works too.
import { useEffect, useRef } from 'react'
import { playSound } from '../lib/sound'
import './Keys.css'

const ROWS = ['QWERTYUIOP', 'ASDFGHJKL', '+ZXCVBNM-']

/** `onKey` gets a capital letter, '+' for Enter or '-' for Delete. */
export function Keys({ disabled, onKey, state, enter = 'Enter' }: { disabled: boolean; onKey: (k: string) => void; state?: (k: string) => { cls: string; says: string } | null; enter?: string }) {
  const latest = useRef(onKey)
  latest.current = onKey
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('[role=dialog]') || (e.target as HTMLElement).tagName === 'INPUT') return
      const k = e.key === 'Enter' ? '+' : e.key === 'Backspace' ? '-' : /^[a-z]$/i.test(e.key) ? e.key.toUpperCase() : null
      if (!k) return
      e.preventDefault()
      latest.current(k)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
  return (
    <div className="keys" aria-label="Keyboard">
      {ROWS.map((row) => (
        <div key={row} className="keys-row">
          {[...row].map((k) => {
            const s = state?.(k)
            return (
              <button key={k} type="button" className={`key${k === '+' || k === '-' ? ' is-wide' : ''}${s ? ` is-${s.cls}` : ''}`} data-k={k} data-silent disabled={disabled} aria-label={k === '+' ? enter : k === '-' ? 'Delete' : `${k}${s ? `, ${s.says}` : ''}`} onClick={(e) => (e.currentTarget.blur(), onKey(k), playSound('tap', { volume: 0.4 }))}>
                {k === '+' ? enter : k === '-' ? <Back /> : k}
              </button>
            )
          })}
        </div>
      ))}
    </div>
  )
}

const Back = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M9 6h10a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5H9l-5.5-6z" strokeDasharray="3.2 2.2" />
    <path d="m12 9.8 4.4 4.4m0-4.400L12 14.2" />
  </svg>
)
