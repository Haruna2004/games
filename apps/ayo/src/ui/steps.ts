// Plays the last move back one seed at a time.
import { useLayoutEffect, useState } from 'react'
import type { Move, View } from '../../shared/game'

const DROP_MS = 130
const TAKE_MS = 420
const pace = (m: Move) => (m.sown.length > 12 ? 80 : DROP_MS)
/** How long a move takes to show. */
export const showTime = (m: Move | null) => (m ? 120 + m.sown.length * pace(m) + (m.took.length ? TAKE_MS : 0) + 120 : 0)

export interface Frame {
  pits: number[]
  stores: [number, number]
  drop: number | null // where a seed has just landed
  taking: number[]
  hand: number // seeds still to sow
}

const still = (v: View): Frame => ({ pits: v.pits, stores: v.stores, drop: null, taking: [], hand: 0 })

export function useSteps(v: View, onDrop: (n: number) => void, onTake: () => void): Frame & { busy: boolean } {
  const [shown, setShown] = useState<{ ply: number; frame: Frame | null }>({ ply: v.ply, frame: null })
  useLayoutEffect(() => {
    const m = v.last
    if (v.ply === shown.ply) return
    if (!m || matchMedia('(prefers-reduced-motion: reduce)').matches) return setShown({ ply: v.ply, frame: null })
    const pits = v.before.slice()
    pits[m.from] = 0
    const stores: [number, number] = [v.stores[0], v.stores[1]]
    const taken = m.took.reduce((n, i) => n + v.before[i] + m.sown.filter((k) => k === i).length, 0)
    if (v.result?.reason !== 'blocked' && v.result?.reason !== 'fifty' && v.result?.reason !== 'draw') stores[m.seat] -= taken
    else {
      // what was left on the board has already been added: show the stores as they were
      const swept = [0, 0]
      const end = v.before.slice()
      end[m.from] = 0
      for (const k of m.sown) end[k]++
      for (const k of m.took) end[k] = 0
      end.forEach((n, i) => (swept[i < 6 ? 0 : 1] += n))
      stores[0] -= swept[0]
      stores[1] -= swept[1]
      stores[m.seat] -= taken
    }
    const timers: ReturnType<typeof setTimeout>[] = []
    const later = (ms: number, f: () => void) => timers.push(setTimeout(f, ms))
    const show = (frame: Frame | null) => setShown({ ply: v.ply, frame })
    show({ pits: pits.slice(), stores, drop: null, taking: [], hand: m.sown.length })
    m.sown.forEach((k, n) =>
      later(120 + n * pace(m), () => {
        pits[k]++
        onDrop(n)
        show({ pits: pits.slice(), stores, drop: k, taking: [], hand: m.sown.length - n - 1 })
      }),
    )
    const sown = 120 + m.sown.length * pace(m)
    if (m.took.length) later(sown, () => (onTake(), show({ pits: pits.slice(), stores, drop: null, taking: m.took, hand: 0 })))
    later(showTime(m) - 60, () => show(null))
    return () => timers.forEach(clearTimeout)
    // a move is told apart by its ply alone
  }, [v.ply])
  // the render before the first frame: hold the old board still
  if (v.ply !== shown.ply) return { ...(v.last ? { ...still(v), pits: v.before } : still(v)), busy: true }
  return shown.frame ? { ...shown.frame, busy: true } : { ...still(v), busy: false }
}
