// One or two stuffed dice on the dock, with a hint beside it. Shared by the dice games.
import { useEffect, useState } from 'react'
import { haptic, playSound } from '../lib/sound'
import './Die.css'

export const ROLL_MS = 420
const PIPS = [[], [4], [2, 6], [2, 4, 6], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]]

interface Props {
  faces: number[]
  /** Thread colour of whoever is rolling, 0 to 3. */
  tone: number
  ready: boolean
  rolling: boolean
  hint: string
  /** Changes with every action: the answer to a roll has arrived. */
  ply: number
  onRoll: () => void
  /** Already used: faded. */
  used?: (i: number) => boolean
  /** The die about to be used, and choosing the other one instead. */
  picked?: number | null
  onPick?: (i: number) => void
}

export function DieDock({ faces, tone, ready, rolling, hint, ply, onRoll, used, picked = null, onPick }: Props) {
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
      <div className="dice">
        {faces.map((face, i) => {
          const pick = !ready && !!onPick && !used?.(i)
          const state = ready ? ' is-ready' : used?.(i) ? ' is-used' : picked === i ? ' is-picked' : ''
          return (
            <button
              key={i}
              type="button"
              className={`die is-c${tone}${state}${rolling || asked ? ' is-rolling' : ''}`}
              onClick={ready ? roll : () => onPick?.(i)}
              disabled={!ready && !pick}
              aria-label={ready ? (faces.length > 1 ? 'Roll the dice' : 'Roll the die') : `${pick ? 'Use the die' : 'Die'}: ${face}`}
              aria-pressed={pick ? picked === i : undefined}
              data-silent={ready || undefined}
            >
              {Array.from({ length: 9 }, (_, k) => (
                <span key={k} className={PIPS[face].includes(k) ? 'pip' : undefined} />
              ))}
            </button>
          )
        })}
      </div>
      <span className="die-hint" role="status">
        {hint}
      </span>
    </div>
  )
}
