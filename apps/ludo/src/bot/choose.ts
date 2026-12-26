// The ludo computer: scores each move, and the best one that could follow it with the other die.
import type { Level } from '@kit/lib/settings'
import { seatsOf } from '../../../../kit/shared/table'
import { BASE, HOME, LANE, LOOP, STARS, loopSquare, movable, rules, usable, type Action, type State, type View } from '../../shared/game'

/** How many enemy pieces could land here with one die, or with both together (less likely). */
function danger(v: State, seat: number, at: number): number {
  const sq = loopSquare(v.corner[seat], at)
  if (sq < 0 || STARS.includes(sq)) return 0
  let n = 0
  for (const foe of seatsOf(v.active))
    if (foe !== seat)
      for (const f of v.pieces[foe]) {
        const from = loopSquare(v.corner[foe], f)
        const gap = from < 0 ? 0 : (sq - from + LOOP) % LOOP
        if (gap >= 1 && gap <= 12 && f + gap < LANE) n += gap <= 6 ? 1 : 0.3
      }
  return n
}

type Move = Extract<Action, { t: 'move' }>
/** Every different thing to do. Pieces standing together are the same choice. */
export const choices = (v: State): Move[] =>
  usable(v, v.turn).flatMap((d) => movable(v, v.turn, d).filter((p, i, all) => all.findIndex((q) => v.pieces[v.turn][q] === v.pieces[v.turn][p]) === i).map((p): Move => ({ t: 'move', p, d })))

function score(v: State, { p, d }: Move): number {
  const seat = v.turn
  const at = v.pieces[seat][p]
  const to = at === BASE ? 0 : at + d
  const sq = loopSquare(v.corner[seat], to)
  let s = to / 10
  if (at === BASE) s += 32
  if (to === HOME) s += 40
  else if (to >= LANE && at < LANE) s += 24
  if (sq >= 0 && !STARS.includes(sq))
    for (const foe of seatsOf(v.active)) if (foe !== seat) for (const f of v.pieces[foe]) if (loopSquare(v.corner[foe], f) === sq) s += 40 + f
  if (sq >= 0 && STARS.includes(sq)) s += 10
  // leaving danger is good, walking into it is bad, and worse the further you've come
  return s + danger(v, seat, at) * (6 + at / 4) - danger(v, seat, to) * (6 + to / 4)
}

export function chooseMove(v: View, level: Level, rand: () => number = Math.random): Action {
  if (!v.dice.length) return { t: 'roll' }
  const options = choices(v)
  if (level === 'easy' || (level === 'medium' && rand() < 0.25)) return options[Math.floor(rand() * options.length)]
  const total = (m: Move) => {
    const after = rules.apply(v, v.turn, m)
    return score(v, m) + (after.dice.length && !after.result ? Math.max(...choices(after).map((n) => score(after, n))) : 0) + rand()
  }
  return options.map((m) => [total(m), m] as const).sort((a, b) => b[0] - a[0])[0][1]
}
