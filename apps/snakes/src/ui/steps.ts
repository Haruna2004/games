// Turns the last roll into frames: the die, a walk square by square, then the ladder or the snake.
import { useEffect, useRef, useState } from 'react'
import { playSound } from '@kit/lib/sound'
import { ROLL_MS } from '@kit/table/Die'
import type { Event, View } from '../../shared/game'

const STEP_MS = 150
export const RIDE_MS = 620

/** How long the last roll takes to show. The computer waits for it. */
export const showTime = (events: Event[]) =>
  events.reduce((ms, e) => ms + (e.k === 'roll' ? ROLL_MS : e.k === 'walk' ? (e.to - e.from) * STEP_MS : e.k === 'climb' || e.k === 'slide' ? RIDE_MS + 120 : e.k === 'stay' ? 350 : 0), 0)

export function useSteps(view: View) {
  const [at, setAt] = useState(view.at)
  const [rolling, setRolling] = useState(false)
  const [riding, setRiding] = useState<number | null>(null)
  const [busy, setBusy] = useState(false) // still catching up with the last roll
  const seen = useRef(view.ply)
  useEffect(() => {
    const fresh = view.ply === seen.current + 1
    seen.current = view.ply
    const settle = () => {
      setAt(view.at)
      setRolling(false)
      setRiding(null)
      setBusy(false)
    }
    if (!fresh || matchMedia('(prefers-reduced-motion: reduce)').matches) return settle()
    const timers: ReturnType<typeof setTimeout>[] = []
    let t = 0
    const later = (f: () => void) => timers.push(setTimeout(f, t))
    const put = (seat: number, n: number) => setAt((old) => old.map((v, s) => (s === seat ? n : v)))
    setBusy(true)
    for (const e of view.events) {
      if (e.k === 'roll') {
        setRolling(true)
        t += ROLL_MS
        later(() => {
          setRolling(false)
          playSound('drop', { rate: 1.3, volume: 0.6 })
        })
      } else if (e.k === 'walk') {
        for (let n = e.from + 1; n <= e.to; n++) {
          later(() => {
            put(e.seat, n)
            playSound('tick', { rate: 0.95 + n / 300, volume: 0.7 })
          })
          t += STEP_MS
        }
      } else if (e.k === 'climb' || e.k === 'slide') {
        t += 120
        later(() => {
          setRiding(e.seat)
          put(e.seat, e.to)
          playSound(e.k === 'climb' ? 'undo' : 'snip', { rate: e.k === 'climb' ? 1.25 : 0.8 })
        })
        t += RIDE_MS
      }
    }
    later(settle) // whatever happened, end on the truth
    return () => {
      timers.forEach(clearTimeout)
      settle()
    }
    // the view is replaced as a whole with every action
  }, [view.ply])
  return { at, rolling, riding, busy }
}
