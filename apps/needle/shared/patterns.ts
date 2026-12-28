// Shapes to sew, easy to hard. Drawn in a 100 by 100 square, then holes are punched along them.
export type Pt = [number, number]

const ring = (n: number, at: (t: number) => Pt): Pt[] => Array.from({ length: n + 1 }, (_, i) => at((i / n) * Math.PI * 2))
const SHAPES = {
  stairs: { name: 'Stairs', path: [[14, 84], [14, 66], [32, 66], [32, 48], [50, 48], [50, 30], [68, 30], [68, 14], [86, 14]] },
  house: { name: 'House', path: [[24, 84], [24, 46], [14, 46], [50, 14], [86, 46], [76, 46], [76, 84], [24, 84]] },
  diamond: { name: 'Diamond', path: [[50, 88], [12, 42], [30, 18], [70, 18], [88, 42], [50, 88]] },
  heart: { name: 'Heart', path: ring(60, (t) => [50 + 2.3 * 16 * Math.sin(Math.PI + t) ** 3, 48 + 2.3 * -(13 * Math.cos(Math.PI + t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * (Math.PI + t)) - Math.cos(4 * t))]) },
  fish: { name: 'Fish', path: [...Array.from({ length: 31 }, (_, i): Pt => [46 + 36 * Math.cos(0.42 + (i / 30) * (Math.PI * 2 - 0.84)), 50 + 26 * Math.sin(0.42 + (i / 30) * (Math.PI * 2 - 0.84))]), [92, 74], [88, 50], [92, 26], [78.9, 60.6]] },
  star: { name: 'Star', path: Array.from({ length: 11 }, (_, i): Pt => [50 + (i % 2 ? 17 : 41) * Math.sin((i * Math.PI) / 5), 53 - (i % 2 ? 17 : 41) * Math.cos((i * Math.PI) / 5)]) },
  flower: { name: 'Flower', path: ring(120, (t) => [50 + (29 + 11 * Math.cos(5 * t)) * Math.sin(t), 50 - (29 + 11 * Math.cos(5 * t)) * Math.cos(t)]) },
  spiral: { name: 'Spiral', path: Array.from({ length: 121 }, (_, i): Pt => [50 + (4 + i * 0.31) * Math.cos((i / 120) * Math.PI * 5), 50 + (4 + i * 0.31) * Math.sin((i / 120) * Math.PI * 5)]) },
} satisfies Record<string, { name: string; path: Pt[] }>

export type PatternId = keyof typeof SHAPES
export const PATTERN_IDS = Object.keys(SHAPES) as PatternId[]
export const nameOfPattern = (id: PatternId) => SHAPES[id].name

const GAP = 80
/** Evenly spaced holes, corners always kept. 0 to 1000. */
function punch(path: Pt[]): Pt[] {
  const p = path.map(([x, y]): Pt => [x * 10, y * 10])
  const sharp = (i: number) => {
    const [a, b, c] = [p[i - 1], p[i], p[i + 1]]
    const turn = Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0])
    return Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) > 0.5
  }
  const holes: Pt[] = [p[0]]
  let from = 0
  for (let i = 1; i < p.length; i++) {
    if (i < p.length - 1 && !sharp(i)) continue
    // one smooth run, from corner to corner
    const run = p.slice(from, i + 1)
    const long = run.slice(1).map((q, k) => Math.hypot(q[0] - run[k][0], q[1] - run[k][1]))
    const total = long.reduce((a, b) => a + b, 0)
    const n = Math.max(1, Math.round(total / GAP))
    for (let h = 1; h <= n; h++) {
      let left = (total * h) / n
      let k = 0
      while (k < long.length - 1 && left > long[k]) left -= long[k++]
      const t = Math.min(1, left / long[k])
      holes.push([run[k][0] + (run[k + 1][0] - run[k][0]) * t, run[k][1] + (run[k + 1][1] - run[k][1]) * t])
    }
    from = i
  }
  return holes.map(([x, y]) => [Math.round(x), Math.round(y)])
}
export const HOLES = Object.fromEntries(PATTERN_IDS.map((id) => [id, punch(SHAPES[id].path as Pt[])])) as Record<PatternId, Pt[]>
