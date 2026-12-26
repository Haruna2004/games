// The Patchwords computer: finds every legal play (Appel & Jacobson's method), then picks one to suit its level.
import type { Level } from '@kit/lib/settings'
import { BLANK, BONUS, CELLS, CENTRE, LETTERS, N, RACK, SQUARES, empty, type Action, type Placed, type Tile, type View } from '../../shared/game'
import { ROOT, code, step, type Words } from '../../shared/words'

export interface Found {
  tiles: Placed[]
  score: number
}

const POINTS = Array.from({ length: 26 }, (_, i) => LETTERS[String.fromCharCode(65 + i)][0])
const ALL = (1 << 26) - 1

export function allPlays(g: Words, board: (Tile | null)[], rack: string[]): Found[] {
  const out: Found[] = []
  const left = new Int8Array(27) // 26 = blanks
  for (const l of rack) left[l === BLANK ? 26 : code(l)]++
  const first = empty(board)

  for (const across of [true, false]) {
    // the same code plays rows and columns: `sq` maps (line, position) to a square
    const sq = (line: number, p: number) => (across ? line * N + p : p * N + line)
    // letters that also fit the crossing word, and what that word is worth without them
    const fits = new Int32Array(CELLS).fill(ALL)
    const cross = new Int16Array(CELLS).fill(-1)
    const gap = across ? N : 1
    for (let line = 0; line < N; line++)
      for (let p = 0; p < N; p++) {
        const i = sq(line, p)
        if (board[i]) continue
        const before: Tile[] = []
        const after: Tile[] = []
        for (let k = line - 1; k >= 0 && board[i - (line - k) * gap]; k--) before.unshift(board[i - (line - k) * gap]!)
        for (let k = line + 1; k < N && board[i + (k - line) * gap]; k++) after.push(board[i + (k - line) * gap]!)
        if (!before.length && !after.length) continue
        cross[i] = [...before, ...after].reduce((n, t) => n + (t.blank ? 0 : LETTERS[t.l][0]), 0)
        let node = ROOT
        for (const t of before) node = node && step(g, node, code(t.l)) >>> 7
        let mask = 0
        if (node)
          for (let c = 0; c < 26; c++) {
            let e = step(g, node, c)
            for (const t of after) e = e && step(g, e >>> 7, code(t.l))
            if (e & 64) mask |= 1 << c
          }
        fits[i] = mask
      }

    for (let line = 0; line < N; line++) {
      const laid: Placed[] = []
      const isAnchor = (p: number) => {
        const i = sq(line, p)
        if (board[i]) return false
        return first ? i === CENTRE : cross[i] >= 0 || (p > 0 && !!board[sq(line, p - 1)]) || (p < N - 1 && !!board[sq(line, p + 1)])
      }
      /** Walks right from p. `sum` and `times` are the main word so far, `side` the crossing words. */
      const right = (p: number, node: number, end: boolean, anchor: number, sum: number, times: number, side: number) => {
        const here = p < N ? board[sq(line, p)] : null
        if (here) {
          const e = step(g, node, code(here.l))
          if (e) right(p + 1, e >>> 7, (e & 64) !== 0, anchor, sum + (here.blank ? 0 : LETTERS[here.l][0]), times, side)
          return
        }
        if (end && p > anchor && laid.length) out.push({ tiles: laid.slice(), score: sum * times + side + (laid.length === RACK ? BONUS : 0) })
        if (p >= N || !node) return
        const i = sq(line, p)
        for (let k = node; ; k++) {
          const e = g[k]
          const c = e & 31
          if (fits[i] & (1 << c))
            for (const blank of [false, true]) {
              const slot = blank ? 26 : c
              if (!left[slot]) continue
              left[slot]--
              const l = String.fromCharCode(65 + c)
              laid.push(blank ? { i, l, blank: true } : { i, l })
              const kind = SQUARES[i]
              const v = (blank ? 0 : POINTS[c]) * (kind === 'dl' ? 2 : kind === 'tl' ? 3 : 1)
              const x = kind === 'dw' ? 2 : kind === 'tw' ? 3 : 1
              right(p + 1, e >>> 7, (e & 64) !== 0, anchor, sum + v, times * x, side + (cross[i] >= 0 ? (cross[i] + v) * x : 0))
              laid.pop()
              left[slot]++
            }
          if (e & 32) break
        }
      }
      // start every word at each square that can reach an anchor before it runs out of letters
      let from = 0
      for (let a = 0; a < N; a++) {
        if (!isAnchor(a)) continue
        let start = a
        while (start > 0 && board[sq(line, start - 1)]) start--
        if (start < a) right(start, ROOT, false, a, 0, 1, 0)
        else for (let s = Math.max(from, a - rack.length + 1); s <= a; s++) if (!(s > 0 && board[sq(line, s - 1)])) right(s, ROOT, false, a, 0, 1, 0)
        from = a + 1 // plays covering an earlier anchor were found from there
      }
    }
  }
  // a single letter can be found both ways round, with the same score
  return out
}

/** How good the letters you keep are: blanks and S are worth holding, clutter isn't. */
function keep(rack: string[], used: Placed[]): number {
  const rest = rack.slice()
  for (const t of used) rest.splice(rest.indexOf(t.blank ? BLANK : t.l), 1)
  let v = 0
  const count = new Map<string, number>()
  for (const l of rest) {
    const n = count.get(l) ?? 0
    count.set(l, n + 1)
    v += (l === BLANK ? 25 : l === 'S' ? 8 : 'QJVW'.includes(l) ? -5 : 'EARTIN'.includes(l) ? 1.5 : 0) - n * 3
  }
  const vowels = rest.filter((l) => 'AEIOU'.includes(l)).length
  return rest.length ? v - Math.abs(vowels - (rest.length - vowels)) : 0
}

export function chooseMove(g: Words, v: View, level: Level, rand: () => number = Math.random): Action {
  const plays = allPlays(g, v.board, v.rack)
  if (!plays.length) return v.bag >= RACK ? { t: 'swap', letters: v.rack } : { t: 'pass' }
  if (level === 'hard') {
    const value = (p: Found) => p.score + (v.bag ? keep(v.rack, p.tiles) : 0)
    const best = plays.reduce((a, b) => (value(b) > value(a) ? b : a))
    if (best.score < 12 && v.bag >= RACK && keep(v.rack, []) < -12) return { t: 'swap', letters: v.rack.filter((l) => l !== BLANK && l !== 'S') }
    return { t: 'place', tiles: best.tiles }
  }
  // gentler: aim for a believable score instead of the best one
  const aim = level === 'easy' ? 6 + rand() * 9 : 14 + rand() * 13
  const pool = level === 'easy' ? plays.filter((p) => p.tiles.length <= 4) : plays
  const pick = (pool.length ? pool : plays).reduce((a, b) => (Math.abs(b.score - aim) < Math.abs(a.score - aim) ? b : a))
  return { t: 'place', tiles: pick.tiles }
}
