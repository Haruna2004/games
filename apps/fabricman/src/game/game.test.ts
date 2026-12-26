import { describe, expect, it } from 'vitest'
import { DIE_TIME, Game, SAFE_TIME, SPAWNS, type GameEvent } from './game'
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

describe('versus', () => {
  const versus = (penalty = 500) => {
    const g = new Game()
    g.mode = 'versus'
    g.penalty = penalty
    g.start()
    while (g.phase !== 'play') g.tick()
    g.drain()
    return g
  }
  const run = (g: Game, seconds: number) => {
    const ev: GameEvent[] = []
    for (let i = 0; i < seconds * 60; i++) {
      g.tick()
      ev.push(...g.drain())
    }
    return ev
  }
  const parkMoths = (g: Game) => {
    for (const m of g.moths) m.mode = 'pen'
    g.spec.idleRelease = 1e9
    g.spec.release = [1e9, 1e9, 1e9]
  }

  it('starts two heroes on their own sides, each steered on its own', () => {
    const g = new Game()
    g.mode = 'versus'
    g.start()
    expect(g.players).toHaveLength(2)
    expect(g.players.map((p) => [p.hero.x, p.hero.y])).toEqual(SPAWNS.map((s) => [s.x, s.y]))
    while (g.phase !== 'play') g.tick()
    parkMoths(g)
    run(g, 0.5) // each walks off the way it faces: left and right
    expect(g.players[0].hero.x).toBeLessThan(SPAWNS[0].x)
    expect(g.players[1].hero.x).toBeGreaterThan(SPAWNS[1].x)
  })

  it('solo still has a single player', () => {
    const g = new Game()
    g.start()
    expect(g.players).toHaveLength(1)
    expect(g.versus).toBe(false)
  })

  it('a moth costs a life and points, then respawns with a short safety', () => {
    const g = versus(500)
    const p = g.players[0]
    p.score = 300
    const m = g.moths[0]
    m.x = p.hero.x
    m.y = p.hero.y
    const ev = run(g, 1 / 60)
    expect(ev.some((e) => e.type === 'death' && e.who === 0)).toBe(true)
    expect(p.lives).toBe(2)
    expect(p.score).toBe(0) // never below zero
    expect(g.phase).toBe('play') // no global freeze in versus
    const after = run(g, DIE_TIME + 0.05)
    expect(after.some((e) => e.type === 'respawn' && e.who === 0)).toBe(true)
    expect(p.safe).toBeGreaterThan(0)
    expect([p.hero.x, p.hero.y]).not.toEqual([NaN, NaN])
    // still safe: a moth on top does nothing
    m.mode = 'active'
    m.fright = false
    m.x = p.hero.x
    m.y = p.hero.y
    run(g, 1 / 60)
    expect(p.lives).toBe(2)
    run(g, SAFE_TIME)
    expect(p.safe).toBe(0)
  })

  it('only the player who ate the button can catch the rival', () => {
    const g = versus(500)
    parkMoths(g)
    const [a, b] = g.players
    // no power: passing through each other is harmless
    b.hero.x = a.hero.x
    b.hero.y = a.hero.y
    run(g, 1 / 60)
    expect(a.lives + b.lives).toBe(6)

    const bi = pellets.findIndex((p) => p.power)
    a.hero.x = pellets[bi].x
    a.hero.y = pellets[bi].y
    b.hero.x = 1
    b.hero.y = 29
    run(g, 1 / 60)
    expect(g.powered).toBe(0)
    b.score = 800
    b.hero.x = a.hero.x
    b.hero.y = a.hero.y
    const before = a.score
    const ev = run(g, 1 / 60)
    expect(ev.find((e) => e.type === 'caught')).toMatchObject({ who: 0, victim: 1, points: 500 })
    expect(a.score - before).toBe(500)
    expect(b.score).toBe(300)
    expect(b.lives).toBe(2)
    expect(a.lives).toBe(3)
  })

  it('a later button moves the power to the other player', () => {
    const g = versus()
    parkMoths(g)
    const buttons = pellets.filter((p) => p.power)
    const [a, b] = g.players
    a.hero.x = buttons[0].x
    a.hero.y = buttons[0].y
    run(g, 1 / 60)
    expect(g.powered).toBe(0)
    b.hero.x = buttons[1].x
    b.hero.y = buttons[1].y
    run(g, 1 / 60)
    expect(g.powered).toBe(1)
  })

  it('ends the round when a player runs out of lives; highest score wins', () => {
    const g = versus(200)
    const [a, b] = g.players
    a.score = 100
    b.score = 5000
    let over: GameEvent | undefined
    for (let n = 0; n < 3; n++) {
      const m = g.moths[0]
      m.mode = 'active'
      m.fright = false
      m.x = b.hero.x
      m.y = b.hero.y
      a.hero.x = 1 // keep the other player clear of the moth
      a.hero.y = 1
      const ev = run(g, DIE_TIME + SAFE_TIME + 0.1)
      over = ev.find((e) => e.type === 'roundOver') ?? over
    }
    expect(g.phase).toBe('over')
    expect(b.out).toBe(true)
    expect(over).toMatchObject({ type: 'roundOver', winner: 1 })
  })

  it('a cleared hoop ends the round instead of starting level 2', () => {
    const g = versus()
    parkMoths(g)
    for (let i = 0; i < g.present.length; i++) g.present[i] = 0
    const last = pellets.findIndex((p) => p.x === SPAWNS[0].x - 1 && p.y === SPAWNS[0].y)
    g.present[last] = 1
    g.left = 1
    const ev = run(g, 4)
    expect(g.level).toBe(1)
    expect(g.phase).toBe('over')
    expect(ev.find((e) => e.type === 'roundOver')).toMatchObject({ winner: 0 })
  })

  it('keeps both heroes and the moths out of walls over long random play', () => {
    for (const seed of [7, 8, 9]) {
      const g = new Game()
      g.mode = 'versus'
      g.seed(rng(seed))
      g.start()
      const r = rng(seed * 13)
      for (let i = 0; i < 180 * 60 && g.phase !== 'over'; i++) {
        if (i % 20 === 0) g.steer(Math.floor(r() * 4) as Dir, 0)
        if (i % 23 === 0) g.steer(Math.floor(r() * 4) as Dir, 1)
        g.tick()
        g.drain()
        for (const p of g.players) {
          expect(Number.isFinite(p.hero.x) && Number.isFinite(p.hero.y)).toBe(true)
          expect(tileAt(Math.round(p.hero.x), Math.round(p.hero.y))).toBe(T.Floor)
          expect(p.score).toBeGreaterThanOrEqual(0)
        }
        for (const m of g.moths) if (m.mode === 'active') expect(tileAt(Math.round(m.x), Math.round(m.y))).not.toBe(T.Wall)
      }
    }
  })
})
