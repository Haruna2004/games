// A stuffed die on the dock, with a hint beside it. Shared by the dice games.
import { useEffect, useState } from 'react'
import { haptic, playSound } from '../lib/sound'
import './Die.css'

export const ROLL_MS = 420
const PIPS = [[], [4], [2, 6], [2, 4, 6], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]]

interface Props {
  face: number
  /** Thread colour of whoever is rolling, 0 to 3. */
  tone: number
  ready: boolean
  rolling: boolean
  hint: string
  /** Changes with every action: the answer to a roll has arrived. */
  ply: number
  onRoll: () => void
}

export function DieDock({ face, tone, ready, rolling, hint, ply, onRoll }: Props) {
  const [asked, setAsked] = useState(false) // tapped, waiting for the room to throw it
  useEffect(() => setAsked(false), [ply])
  useEffect(() => {
    if (!asked) return
    const t = setTimeout(() => setAsked(false), 3000) // it never answered
    return () => clearTimeout(t)
  }, [asked])
  const roll = () => {
    if (!ready || asked) return
    setAsked(true)
    playSound('tap')
    haptic(12)
    onRoll()
  }
  return (
    <div className="die-dock">
      <button type="button" className={`die is-c${tone}${ready ? ' is-ready' : ''}${rolling || asked ? ' is-rolling' : ''}`} onClick={roll} disabled={!ready} aria-label={ready ? 'Roll the die' : `Die: ${face}`} data-silent>
        {Array.from({ length: 9 }, (_, i) => (
          <span key={i} className={PIPS[face].includes(i) ? 'pip' : undefined} />
        ))}
      </button>
      <span className="die-hint" role="status">
        {hint}
      </span>
    </div>
  )
}
