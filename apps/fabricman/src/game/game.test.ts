import { describe, expect, it } from 'vitest'
import { Game } from './game'
import { DX, DY, H, HERO_START, heroOpen, LAYOUT, pellets, PEN_EXIT, T, tileAt, W, type Dir } from './maze'
import { rng } from '../render/stitch'
import { level } from './levels'

describe('maze', () => {
  it('is a clean rectangle and mirrors left to right', () => {
    for (const row of LAYOUT) {
      expect(row.length).toBe(W)
      expect(row).toBe([...row].reverse().join(''))
    }
  })

  it('has no dead ends on the floor', () => {
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (!heroOpen(x, y)) continue
        let n = 0
        for (let d = 0; d < 4; d++) if (heroOpen(x + DX[d], y + DY[d])) n++
        expect(n, `tile ${x},${y}`).toBeGreaterThanOrEqual(2)
      }
    }
  })

  it('lets the hero reach every pellet from the start', () => {
    const seen = new Set<string>()
    const q: [number, number][] = [[HERO_START.x, HERO_START.y]]
    while (q.length) {
      const [x, y] = q.pop()!
      const k = `${x},${y}`
      if (seen.has(k) || !heroOpen(x, y)) continue
      seen.add(k)
      for (let d = 0; d < 4; d++) {
        let nx = x + DX[d]
        if (nx < -1) nx = W
        if (nx > W) nx = -1
        q.push([nx, y + DY[d]])
      }
    }
    for (const p of pellets) expect(seen.has(`${p.x},${p.y}`)).toBe(true)
  })

  it('has four buttons', () => {
    expect(pellets.filter((p) => p.power).length).toBe(4)
    expect(tileAt(PEN_EXIT.x, PEN_EXIT.y + 1)).toBe(T.Door)
  })
})

/** A bot that wanders: random turn wishes every so often. */
function autoplay(g: Game, seconds: number, seed: number, onStep?: () => void) {
  const r = rng(seed)
  for (let i = 0; i < seconds * 60; i++) {
    if (i % 20 === 0) g.steer(Math.floor(r() * 4) as Dir)
    g.tick()
    g.drain()
    onStep?.()
    if (g.phase === 'over') break
  }
}

describe('game', () => {
  it('starts with a ready pause, then moves the hero', () => {
    const g = new Game()
    g.start()
    expect(g.phase).toBe('ready')
    for (let i = 0; i < 60 * 4; i++) g.tick()
    expect(g.phase).not.toBe('ready')
    expect(g.hero.x).not.toBe(HERO_START.x)
  })

  it('never puts anyone inside a wall over long random play', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const g = new Game()
      g.seed(rng(seed * 99))
      g.start()
      autoplay(g, 240, seed, () => {
        const h = g.hero
        expect(Number.isFinite(h.x) && Number.isFinite(h.y)).toBe(true)
        expect(tileAt(Math.round(h.x), Math.round(h.y))).toBe(T.Floor)
        for (const m of g.moths) {
          expect(Number.isFinite(m.x) && Number.isFinite(m.y)).toBe(true)
          if (m.mode === 'active') expect(tileAt(Math.round(m.x), Math.round(m.y))).not.toBe(T.Wall)
        }
      })
    }
  })

  it('lets every moth out of the pen eventually', () => {
    const g = new Game()
    g.start()
    g.spec.hit = -1 // untouchable, so the run is not cut short
    const out = new Set<number>()
    for (let i = 0; i < 60 * 60; i++) {
      g.tick()
      for (const m of g.moths) if (m.mode !== 'pen') out.add(m.id)
    }
    expect(out.size).toBe(4)
  })

  it('scores pellets and buttons, and clears a level when all are eaten', () => {
    const g = new Game()
    g.start()
    // eat everything but one by hand, then walk onto the last one
    for (let i = 0; i < g.present.length; i++) g.present[i] = 0
    const last = pellets.findIndex((p) => p.x === HERO_START.x - 1 && p.y === HERO_START.y)
    expect(last).toBeGreaterThanOrEqual(0)
    g.present[last] = 1
    g.left = 1
    for (let i = 0; i < 60 * 5 && g.phase !== 'clear'; i++) g.tick()
    expect(g.phase).toBe('clear')
    expect(g.score).toBe(10)
    for (let i = 0; i < 60 * 3; i++) g.tick()
    expect(g.level).toBe(2)
    expect(g.left).toBe(g.total)
  })

  it('makes moths edible after a button, with doubling points', () => {
    const g = new Game()
    g.start()
    for (let i = 0; i < 60 * 4; i++) g.tick()
    const bi = pellets.findIndex((p) => p.power)
    const b = pellets[bi]
    g.hero.x = b.x
    g.hero.y = b.y
    g.tick()
    expect(g.frightT).toBeGreaterThan(0)
    const m = g.moths.find((m) => m.mode === 'active')!
    expect(m.fright).toBe(true)
    m.x = g.hero.x
    m.y = g.hero.y
    const before = g.score
    g.tick()
    expect(g.score - before).toBe(200)
    expect(m.mode).toBe('eaten')
  })

  it('loses a life on contact and ends after the last one', () => {
    const g = new Game()
    g.start()
    const lives = g.lives
    for (let n = 0; n < lives; n++) {
      while (g.phase !== 'play') g.tick()
      const m = g.moths[0]
      m.x = g.hero.x
      m.y = g.hero.y
      g.tick()
      expect(g.phase).toBe('dying')
      for (let i = 0; i < 60 * 2.2; i++) g.tick()
    }
    expect(g.phase).toBe('over')
  })
})

describe('difficulty', () => {
  it('relaxed always gives the hero a speed edge and ramps up', () => {
    let prev = 0
    for (let n = 1; n <= 30; n++) {
      const r = level(n, 'relaxed')
      expect(r.hero).toBeGreaterThan(r.moth)
      expect(r.hero).toBeGreaterThanOrEqual(r.frantic2)
      expect(r.moth).toBeGreaterThanOrEqual(prev)
      prev = r.moth
    }
  })

  it('relaxed is gentler than classic on every level', () => {
    for (let n = 1; n <= 20; n++) {
      const r = level(n, 'relaxed')
      const c = level(n, 'classic')
      expect(r.moth).toBeLessThanOrEqual(c.moth)
      expect(r.fright).toBeGreaterThanOrEqual(c.fright)
      expect(r.hit).toBeLessThan(c.hit)
    }
  })

  it('uses the chosen difficulty from the next start', () => {
    const g = new Game()
    g.difficulty = 'classic'
    g.start()
    expect(g.spec).toEqual(level(1, 'classic'))
  })
})
