import type { Level } from '@kit/lib/settings'
import type { Seat } from '../../../../kit/shared/table'
import { free, winLine, type Action, type View } from '../../shared/game'

const solved = new Map<string, number>()
/** How it ends for `me` with best play: above 0 a win (sooner is higher), below 0 a loss, 0 a draw. */
function outcome(b: (Seat | null)[], me: Seat, foe: Seat, mine: boolean): number {
  const open = free(b)
  if (winLine(b)) return mine ? -1 - open.length : 1 + open.length // whoever just moved made it
  if (!open.length) return 0
  const key = b.map((v) => (v === null ? '.' : v === me ? 'm' : 'f')).join('') + mine
  const known = solved.get(key)
  if (known !== undefined) return known
  const scores = open.map((i) => {
    b[i] = mine ? me : foe
    const v = outcome(b, me, foe, !mine)
    b[i] = null
    return v
  })
  const v = mine ? Math.max(...scores) : Math.min(...scores)
  solved.set(key, v)
  return v
}

export function chooseMove(v: View, level: Level, rand: () => number = Math.random): Action {
  const open = free(v.board)
  const any = (from: number[]): Action => ({ t: 'put', i: from[Math.floor(rand() * from.length)] })
  const me = v.turn
  const foe = 1 - me
  if (level === 'easy' && rand() < 0.75) return any(open)
  if (level !== 'hard') {
    // takes a win, stops a loss, otherwise plays anywhere
    for (const who of [me, foe]) {
      const now = open.filter((i) => winLine(v.board.map((s, k) => (k === i ? who : s))))
      if (now.length) return any(now)
    }
    return any(open)
  }
  const b = v.board.slice()
  const scored = open.map((i) => {
    b[i] = me
    const n = outcome(b, me, foe, false)
    b[i] = null
    return [n, i]
  })
  const best = Math.max(...scored.map(([n]) => n))
  return any(scored.filter(([n]) => n === best).map(([, i]) => i))
}
