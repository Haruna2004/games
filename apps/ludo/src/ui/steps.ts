// Turns "this piece went from 3 to 9" into frames, so pieces walk square by square.
import { useEffect, useRef, useState } from 'react'
import { playSound } from '@kit/lib/sound'
import { ROLL_MS } from '@kit/table/Die'
import { BASE, type Event, type View } from '../../shared/game'

const STEP_MS = 130

/** How long the last action takes to show. The computer waits for it. */
export const showTime = (events: Event[]) =>
  events.reduce((ms, e) => ms + (e.k === 'roll' ? ROLL_MS : e.k === 'move' ? Math.max(1, e.to - Math.max(0, e.from)) * STEP_MS : e.k === 'hit' ? 260 : e.k === 'stuck' ? 500 : 0), 0)

/** The pieces and die as they should look right now. */
export function useSteps(view: View) {
  const [pieces, setPieces] = useState(view.pieces)
  const [rolling, setRolling] = useState(false)
  const [busy, setBusy] = useState(false) // still showing the last action
  const seen = useRef(view.ply)
  useEffect(() => {
    const fresh = view.ply === seen.current + 1
    seen.current = view.ply
    if (!fresh || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setPieces(view.pieces)
      setRolling(false)
      setBusy(false)
      return
    }
    const timers: ReturnType<typeof setTimeout>[] = []
    let t = 0
    const later = (f: () => void) => timers.push(setTimeout(f, t))
    const put = (seat: number, p: number, at: number) => setPieces((old) => old.map((row, s) => (s === seat ? row.map((v, i) => (i === p ? at : v)) : row)))
    setBusy(true)
    for (const e of view.events) {
      if (e.k === 'roll') {
        setRolling(true)
        t += ROLL_MS
        later(() => {
          setRolling(false)
          playSound('drop', { rate: 1.3, volume: 0.6 })
        })
      } else if (e.k === 'move') {
        for (let at = e.from === BASE ? 0 : e.from + 1; at <= e.to; at++) {
          later(() => {
            put(e.seat, e.p, at)
            playSound('tick', { rate: 0.95 + at / 200, volume: 0.7 })
          })
          t += STEP_MS
        }
      } else if (e.k === 'hit') {
        later(() => {
          put(e.seat, e.p, BASE)
          playSound('snip')
        })
        t += 260
      }
    }
    // whatever happened, end on the truth
    later(() => {
      setPieces(view.pieces)
      setBusy(false)
    })
    return () => {
      timers.forEach(clearTimeout)
      setPieces(view.pieces)
      setRolling(false)
    }
    // the view is replaced as a whole with every action
  }, [view.ply])
  return { pieces, rolling, busy }
}
