import type { Theme } from '@kit/lib/theme'
import { getCardBack } from '../render/cards'

/** The cards someone holds, peeking out behind their label. */
export function MiniFan({ cards, theme }: { cards: number; theme: Theme }) {
  const n = Math.min(cards, 9)
  if (!n) return null
  return (
    <span className="mini-fan" aria-hidden>
      {Array.from({ length: n }, (_, i) => (
        <img key={i} src={getCardBack(theme)} alt="" style={{ transform: `translateX(${(i - (n - 1) / 2) * 9}px) rotate(${(i - (n - 1) / 2) * 4}deg)` }} />
      ))}
    </span>
  )
}
