// Online two-player games: offer a draw, or give up.
import { useEffect, useState } from 'react'

interface Props {
  /** The other player has a draw on the table. */
  offered: boolean
  /** You have. */
  waiting: boolean
  ply: number
  onDraw: () => void
  onResign: () => void
}

export function DrawResign({ offered, waiting, ply, onDraw, onResign }: Props) {
  const [sure, setSure] = useState(false) // resigning takes two taps
  useEffect(() => setSure(false), [ply])
  return (
    <div className="dock-btns">
      <button type="button" className={`btn dock-btn${offered ? ' is-primary' : ''}`} disabled={waiting} onClick={onDraw}>
        {offered ? 'Accept draw' : waiting ? 'Draw offered' : 'Offer draw'}
      </button>
      <button type="button" className="btn dock-btn" onClick={() => (sure ? onResign() : setSure(true))} onBlur={() => setSure(false)}>
        {sure ? 'Sure?' : 'Resign'}
      </button>
    </div>
  )
}
