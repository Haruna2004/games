// The dots and boxes computer. The whole game is about who has to open the first long chain:
// "hard" counts that out, and gives two boxes away when that keeps the other player on the move.
import type { Level } from '@kit/lib/settings'
import { BOXES, BOXES_OF, SIDES, type Action, type View } from '../../shared/game'

type Board = boolean[] // lines drawn
interface Chain {
  n: number
  loop: boolean
  open: number // a line that opens it
}

const drawn = (b: Board, box: number) => SIDES[box].reduce((n, i) => n + Number(b[i]), 0)
const free = (b: Board) => b.flatMap((v, i) => (v ? [] : [i]))
const closes = (b: Board, i: number) => BOXES_OF[i].some((x) => drawn(b, x) === 3)
const safe = (b: Board, i: number) => BOXES_OF[i].every((x) => drawn(b, x) < 2)
const withLine = (b: Board, i: number) => b.map((v, k) => v || k === i)

/** Takes every box on offer. */
function takeAll(b: Board) {
  let boxes = 0
  let lines = 0
  for (let i = free(b).find((k) => closes(b, k)); i !== undefined; i = free(b).find((k) => closes(b, k))) {
    boxes += BOXES_OF[i].filter((x) => drawn(b, x) === 3).length
    b = withLine(b, i)
    lines++
  }
  return { b, boxes, lines }
}

/** Runs of boxes with two sides left: open one and it all falls. */
export function chains(b: Board): Chain[] {
  const seen = new Set<number>()
  const link = (x: number) => SIDES[x].filter((i) => !b[i])
  const out: Chain[] = []
  for (let start = 0; start < BOXES; start++) {
    if (seen.has(start) || drawn(b, start) !== 2) continue
    const run = new Set([start])
    const inner: number[] = []
    const todo = [start]
    let ends = 0
    while (todo.length) {
      const x = todo.pop()!
      for (const i of link(x)) {
        const next = BOXES_OF[i].find((y) => y !== x)
        if (next === undefined || drawn(b, next) !== 2) ends++
        else {
          if (!inner.includes(i)) inner.push(i)
          if (!run.has(next)) run.add(next), todo.push(next)
        }
      }
    }
    for (const x of run) seen.add(x)
    // a pair is opened in the middle, so it can't be left as a gift
    out.push({ n: run.size, loop: ends === 0, open: run.size === 2 && inner.length ? inner[0] : link(start)[0] })
  }
  return out
}

/** Boxes ahead at the end, for whoever has to open one of these. */
function opening(list: Chain[], memo = new Map<string, number>()): number {
  if (!list.length) return 0
  const key = list.map((c) => (c.loop ? 'o' : '') + c.n).sort().join()
  const known = memo.get(key)
  if (known !== undefined) return known
  const tried = new Set<string>()
  let best = -Infinity
  list.forEach((c, i) => {
    const kind = (c.loop ? 'o' : '') + c.n
    if (tried.has(kind)) return
    tried.add(kind)
    const rest = opening(list.filter((_, k) => k !== i), memo)
    const gift = c.loop ? 4 : 2 // left behind to keep the other one opening
    const all = c.n + rest
    const keep = list.length > 1 && c.n >= (c.loop ? 4 : 3) ? c.n - 2 * gift - rest : -Infinity
    best = Math.max(best, -Math.max(all, keep))
  })
  memo.set(key, best)
  return best
}

class OutOfTime extends Error {}

export function chooseLine(v: View, level: Level, rand: () => number = Math.random, ms = 600): Action {
  const b: Board = v.lines.map((l) => l !== null)
  const any = (from: number[]): Action => ({ t: 'line', i: from[Math.floor(rand() * from.length)] })
  const open = free(b)
  const duel = v.active.filter(Boolean).length === 2
  if (level === 'easy' && rand() < 0.4) return any(open)

  const offered = open.filter((i) => closes(b, i))
  if (offered.length) {
    if (level === 'hard' && duel) {
      const all = takeAll(b)
      const later = free(all.b)
      if ((all.boxes === 2 || all.boxes === 4) && later.length && !later.some((i) => safe(all.b, i))) {
        const rest = opening(chains(all.b))
        // a line that closes nothing but leaves every box in pairs for them
        const gift = open.find((i) => {
          if (closes(b, i)) return false
          const theirs = takeAll(withLine(b, i))
          return theirs.boxes === all.boxes && theirs.lines === all.boxes / 2
        })
        if (gift !== undefined && -all.boxes - rest > all.boxes + rest) return { t: 'line', i: gift }
      }
    }
    return { t: 'line', i: offered[0] }
  }

  const calm = open.filter((i) => safe(b, i))
  if (calm.length) {
    if (level !== 'hard' || !duel || calm.length > 14) return any(calm)
    // few quiet lines left: play them all out
    const end = performance.now() + ms
    const memo = new Map<string, number>()
    let n = 0
    const best = (at: Board, from: number[]): number => {
      if ((++n & 63) === 0 && performance.now() > end) throw new OutOfTime()
      const left = from.filter((i) => !at[i] && safe(at, i))
      if (!left.length) return opening(chains(at))
      const key = at.map(Number).join('')
      const known = memo.get(key)
      if (known !== undefined) return known
      const value = Math.max(...left.map((i) => -best(withLine(at, i), left)))
      memo.set(key, value)
      return value
    }
    try {
      const scored = calm.map((i) => ({ i, n: -best(withLine(b, i), calm) }))
      const top = Math.max(...scored.map((s) => s.n))
      return any(scored.filter((s) => s.n === top).map((s) => s.i))
    } catch (e) {
      if (!(e instanceof OutOfTime)) throw e
      return any(calm)
    }
  }

  // something has to be given away
  const list = chains(b)
  if (!list.length) return any(open)
  if (level === 'hard' && duel) {
    const cost = (c: Chain) => {
      const rest = opening(list.filter((x) => x !== c))
      return Math.max(c.n + rest, list.length > 1 && c.n >= (c.loop ? 4 : 3) ? c.n - (c.loop ? 8 : 4) - rest : -Infinity)
    }
    return { t: 'line', i: list.map((c) => ({ c, n: cost(c) })).sort((x, y) => x.n - y.n || x.c.n - y.c.n)[0].c.open }
  }
  return { t: 'line', i: list.sort((x, y) => x.n - y.n)[0].open }
}
export const anyLine = (v: View): Action => ({ t: 'line', i: v.lines.findIndex((l) => l === null) })
