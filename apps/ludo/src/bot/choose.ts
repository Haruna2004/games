// The ludo computer: scores each piece it could move.
import type { Level } from '@kit/lib/settings'
import { seatsOf } from '../../../../kit/shared/table'
import { BASE, HOME, LANE, LOOP, STARS, loopSquare, movable, type Action, type View } from '../../shared/game'

/** How many enemy pieces could land here with one roll. */
function danger(v: View, seat: number, at: number): number {
  const sq = loopSquare(v.corner[seat], at)
  if (sq < 0 || STARS.includes(sq)) return 0
  let n = 0
  for (const foe of seatsOf(v.active))
    if (foe !== seat)
      for (const f of v.pieces[foe]) {
        const from = loopSquare(v.corner[foe], f)
        const gap = from < 0 ? 0 : (sq - from + LOOP) % LOOP
        if (gap >= 1 && gap <= 6 && f + gap < LANE) n++
      }
  return n
}

export function chooseMove(v: View, level: Level, rand: () => number = Math.random): Action {
  if (v.die === null) return { t: 'roll' }
  const seat = v.turn
  const options = movable(v, seat)
  if (level === 'easy' || (level === 'medium' && rand() < 0.25)) return { t: 'move', p: options[Math.floor(rand() * options.length)] }
  const score = (p: number) => {
    const at = v.pieces[seat][p]
    const to = at === BASE ? 0 : at + v.die!
    const sq = loopSquare(v.corner[seat], to)
    let s = to / 10
    if (at === BASE) s += 32
    if (to === HOME) s += 40
    else if (to >= LANE && at < LANE) s += 24
    if (sq >= 0 && !STARS.includes(sq))
      for (const foe of seatsOf(v.active)) if (foe !== seat) for (const f of v.pieces[foe]) if (loopSquare(v.corner[foe], f) === sq) s += 40 + f
    if (sq >= 0 && STARS.includes(sq)) s += 10
    // leaving danger is good, walking into it is bad, and worse the further you've come
    s += danger(v, seat, at) * (6 + at / 4) - danger(v, seat, to) * (6 + to / 4)
    return s + rand()
  }
  return { t: 'move', p: options.map((p) => [score(p), p]).sort((a, b) => b[0] - a[0])[0][1] }
}
