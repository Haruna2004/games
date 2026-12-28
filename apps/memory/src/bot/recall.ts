// The memory computer. It only knows what has been turned up in front of it, and forgets some of that.
import type { Level } from '@kit/lib/settings'
import type { Action, View } from '../../shared/game'

const KEEPS: Record<Level, number> = { easy: 0.3, medium: 0.6, hard: 0.96 }

export function makeRecall(rand: () => number = Math.random) {
  let deal = -1
  let seenAt = -1
  let known = new Map<number, number>() // card to face

  /** Call with every view, so nothing turned up is missed. */
  function watch(v: View, level: Level) {
    if (v.deal !== deal) [deal, known, seenAt] = [v.deal, new Map(), -1]
    if (v.ply === seenAt) return
    seenAt = v.ply
    for (const i of v.open) if (rand() < KEEPS[level]) known.set(i, v.faces[i]!)
    for (const i of known.keys()) if (v.owner[i] !== null) known.delete(i)
  }

  function choose(v: View, level: Level): Action {
    watch(v, level)
    const one = v.open.length === 1 ? v.open[0] : null
    const left = v.owner.flatMap((o, i) => (o === null && i !== one ? [i] : []))
    const any = (from: number[]): Action => ({ t: 'flip', i: from[Math.floor(rand() * from.length)] })
    const fresh = left.filter((i) => !known.has(i))
    if (one !== null) {
      const twin = left.find((i) => known.get(i) === v.faces[one])
      return twin === undefined ? any(fresh.length ? fresh : left) : { t: 'flip', i: twin }
    }
    const sure = left.find((i) => known.has(i) && left.some((k) => k !== i && known.get(k) === known.get(i)))
    return sure === undefined ? any(fresh.length ? fresh : left) : { t: 'flip', i: sure }
  }
  return { watch, choose }
}
