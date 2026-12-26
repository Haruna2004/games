// Whot's own sheets: picking a shape, and the rules.
import { Sheet } from '@kit/ui/Sheet'
import type { Theme } from '@kit/lib/theme'
import { DECK, SHAPES, type Shape } from '../../shared/game'
import { getCardFace, getShape } from '../render/cards'

export const SHAPE_NAME: Record<Shape, string> = { circle: 'Circle', triangle: 'Triangle', cross: 'Cross', square: 'Square', star: 'Star' }

/** After playing a Whot: which shape do you want? */
export function ShapeSheet({ theme, held, onPick, onClose }: { theme: Theme; held: (s: Shape) => number; onPick: (s: Shape) => void; onClose: () => void }) {
  return (
    <Sheet title="What do you need?" onClose={onClose} compact>
      <div className="shape-grid">
        {SHAPES.map((s) => (
          <button key={s} type="button" className="shape-btn" onClick={() => onPick(s)} aria-label={`${SHAPE_NAME[s]}, you hold ${held(s)}`}>
            <img src={getShape(s, theme)} width={48} height={48} alt="" />
            <span className="shape-name">{SHAPE_NAME[s]}</span>
            <span className="shape-held">{held(s) ? `You have ${held(s)}` : 'None'}</span>
          </button>
        ))}
      </div>
    </Sheet>
  )
}

const RULES: [n: number, card: number, name: string, what: string][] = [
  [1, 0, 'Hold on', 'Play again.'],
  [2, 1, 'Pick two', 'Next player picks 2, or passes it on with another 2.'],
  [8, 6, 'Suspension', 'Next player misses a turn.'],
  [14, 11, 'General market', 'Everyone else picks 1. You play again.'],
  [20, DECK.length - 1, 'Whot', 'Goes on anything except a pick. You call the next shape.'],
]

export function Rules({ theme }: { theme: Theme }) {
  return (
    <>
      <p className="sheet-text">Match the top card by shape or number. Can't, or don't want to? Go to market. First to finish their cards wins.</p>
      <p className="sheet-text">
        <strong>You need a closer.</strong> You can't finish on 1, 2, 8, 14 or 20. If one of those is your last card, it still does its job, then you go to market.
      </p>
      <ul className="rules">
        {RULES.map(([n, card, name, what]) => (
          <li key={n}>
            <img src={getCardFace(card, theme)} alt="" width={40} height={60} />
            <span>
              <strong>
                {n} · {name}
              </strong>
              {what}
            </span>
          </li>
        ))}
      </ul>
      <p className="sheet-text">If the market finishes, everyone counts their cards and the lowest total wins. Stars count double.</p>
    </>
  )
}

export function RulesSheet({ theme, onClose }: { theme: Theme; onClose: () => void }) {
  return (
    <Sheet title="How to play" onClose={onClose}>
      <Rules theme={theme} />
    </Sheet>
  )
}
