// Game rules and simulation. No DOM here: the renderer reads the state, the shell feeds input
// and listens to events (sounds, haptics). Runs at a fixed 60 steps per second.
import {
  BONUS_POINTS, BASE_SPEED, EXTRA_LIFE_AT, level, START_LIVES, type BonusKind, type Difficulty, type LevelSpec,
} from './levels'
import {
  BONUS_SPOT, DOOR, DOWN, DX, DY, H, HERO_START, heroOpen, inTunnel, LEFT, NO_UP, opposite, PEN_CENTER,
  PEN_EXIT, pellets, T, tileAt, UP, W, wrapX, type Dir,
} from './maze'

export const STEP = 1 / 60

export type Phase = 'title' | 'ready' | 'play' | 'eatpause' | 'dying' | 'clear' | 'over'
export type MothMode = 'pen' | 'leaving' | 'active' | 'eaten' | 'entering'

/** 0 chaser, 1 ambusher, 2 flanker, 3 shy */
export type MothId = 0 | 1 | 2 | 3

export interface Hero {
  x: number
  y: number
  /** Position before the last step, for smooth drawing between steps. */
  px: number
  py: number
  dir: Dir
  want: Dir | null
  moving: boolean
  stall: number
  /** Distance walked, drives the chomp. */
  walk: number
}

export interface Moth {
  id: MothId
  x: number
  y: number
  px: number
  py: number
  dir: Dir
  mode: MothMode
  fright: boolean
  dots: number
  /** Seconds alive, drives wing flaps. */
  t: number
}

export interface Popup {
  x: number
  y: number
  points: number
  t: number
}

export type GameEvent =
  | { type: 'start' }
  | { type: 'pellet'; x: number; y: number }
  | { type: 'power'; x: number; y: number }
  | { type: 'eatMoth'; points: number; combo: number }
  | { type: 'frightEnd' }
  | { type: 'bonusShow' }
  | { type: 'bonusEat'; points: number }
  | { type: 'death' }
  | { type: 'lifeLost'; lives: number }
  | { type: 'clear'; level: number }
  | { type: 'levelStart'; level: number }
  | { type: 'extraLife' }
  | { type: 'over'; score: number; level: number }

const SCATTER: [number, number][] = [
  [W - 3, -2],
  [2, -2],
  [W - 1, H + 1],
  [0, H + 1],
]
const HOME_X = [PEN_EXIT.x, PEN_CENTER.x, PEN_CENTER.x - 1, PEN_CENTER.x + 1]
const CORNER = 0.34 // how early (tiles) a buffered turn snaps round a corner
const PAST = 0.2 // how late a turn is still accepted after passing a junction
const EPS = 1e-6

const phaseLen: Partial<Record<Phase, number>> = { eatpause: 0.75, dying: 1.9, clear: 2.6 }

export class Game {
  phase: Phase = 'title'
  phaseT = 0
  paused = false
  level = 1
  /** Chosen difficulty; takes effect at the next start(). */
  difficulty: Difficulty = 'relaxed'
  spec: LevelSpec = level(1)
  score = 0
  lives = START_LIVES
  extraGiven = false
  readonly total = pellets.length
  left = pellets.length
  /** 1 = still there, 0 = eaten. Indexed like `pellets`. */
  readonly present = new Uint8Array(pellets.length)
  private pelletIndex = new Map<number, number>()
  hero!: Hero
  moths!: Moth[]
  frightT = 0
  combo = 0
  private wave = 0
  private waveT = 0
  private idleT = 0
  private afterDeath = false
  private deathCount = 0
  bonus: { kind: BonusKind; t: number } | null = null
  private bonusesShown = 0
  /** Bonus kinds collected, newest last (for the shelf under the hoop). */
  collected: BonusKind[] = []
  popups: Popup[] = []
  /** Seconds since the game started, for ambient animation. */
  clock = 0
  private events: GameEvent[] = []
  private rand = Math.random

  constructor() {
    pellets.forEach((p, i) => this.pelletIndex.set(p.y * W + p.x, i))
    this.resetBoard()
    this.resetActors()
  }

  // ---------- lifecycle ----------

  start() {
    this.level = 1
    this.score = 0
    this.lives = START_LIVES
    this.extraGiven = false
    this.collected = []
    this.startLevel(true)
    this.emit({ type: 'start' })
  }

  /** Back to the attract screen with a fresh board. */
  toTitle() {
    this.resetBoard()
    this.resetActors()
    this.paused = false
    this.setPhase('title')
  }

  private startLevel(first = false) {
    this.spec = level(this.level, this.difficulty)
    this.resetBoard()
    this.resetActors()
    this.afterDeath = false
    this.bonusesShown = 0
    this.setPhase('ready', first ? 3.6 : 1.8)
    this.emit({ type: 'levelStart', level: this.level })
  }

  private resetBoard() {
    this.present.fill(1)
    this.left = this.total
  }

  private resetActors() {
    this.hero = { x: HERO_START.x, y: HERO_START.y, px: HERO_START.x, py: HERO_START.y, dir: LEFT, want: null, moving: true, stall: 0, walk: 0 }
    this.moths = ([0, 1, 2, 3] as MothId[]).map((id) => ({
      id,
      x: HOME_X[id],
      y: id === 0 ? PEN_EXIT.y : PEN_CENTER.y,
      px: HOME_X[id],
      py: id === 0 ? PEN_EXIT.y : PEN_CENTER.y,
      dir: id === 0 ? LEFT : id === 1 ? DOWN : UP,
      mode: id === 0 ? 'active' : 'pen',
      fright: false,
      dots: 0,
      t: id * 0.37,
    }))
    this.frightT = 0
    this.combo = 0
    this.wave = 0
    this.waveT = 0
    this.idleT = 0
    this.bonus = null
    this.popups = []
  }

  private readyLeft = 0
  private setPhase(p: Phase, len?: number) {
    this.phase = p
    this.phaseT = 0
    this.readyLeft = len ?? phaseLen[p] ?? 0
  }

  /** Time left in a timed phase (ready, dying, clear...). */
  get phaseLeft() {
    return Math.max(0, this.readyLeft - this.phaseT)
  }

  drain(): GameEvent[] {
    const e = this.events
    this.events = []
    return e
  }

  private emit(e: GameEvent) {
    this.events.push(e)
  }

  /** Player asks to go somewhere. Kept until it can be done. */
  steer(d: Dir) {
    this.hero.want = d
  }

  // ---------- simulation ----------

  tick(dt = STEP) {
    if (this.paused) return
    const h = this.hero
    h.px = h.x
    h.py = h.y
    for (const m of this.moths) {
      m.px = m.x
      m.py = m.y
    }
    this.clock += dt
    this.phaseT += dt
    for (const p of this.popups) p.t += dt
    this.popups = this.popups.filter((p) => p.t < 1.4)

    switch (this.phase) {
      case 'title':
        for (const m of this.moths) m.t += dt
        return
      case 'ready':
        if (this.phaseT >= this.readyLeft) this.setPhase('play')
        return
      case 'eatpause':
        // frozen beat while the points show; eaten moths keep flying home
        for (const m of this.moths) if (m.mode === 'eaten' || m.mode === 'entering') this.moveMoth(m, dt)
        if (this.phaseT >= this.readyLeft) this.phase = 'play'
        return
      case 'dying':
        if (this.phaseT >= this.readyLeft) this.afterDying()
        return
      case 'clear':
        if (this.phaseT >= this.readyLeft) {
          this.level++
          this.startLevel()
        }
        return
      case 'over':
        for (const m of this.moths) m.t += dt
        return
      case 'play':
        this.play(dt)
    }
  }

  private play(dt: number) {
    const s = this.spec
    // fright timer, then scatter/chase waves (paused while frightened)
    if (this.frightT > 0) {
      this.frightT -= dt
      if (this.frightT <= 0) {
        this.frightT = 0
        for (const m of this.moths) m.fright = false
        this.emit({ type: 'frightEnd' })
      }
    } else if (this.wave < s.waves.length) {
      this.waveT += dt
      if (this.waveT >= s.waves[this.wave]) {
        this.waveT = 0
        this.wave++
        this.reverseAll()
      }
    }

    if (this.bonus && (this.bonus.t -= dt) <= 0) this.bonus = null

    this.idleT += dt
    if (this.idleT >= this.spec.idleRelease) {
      this.idleT = 0
      const m = this.nextInPen()
      if (m) this.release(m)
    }

    this.moveHero(dt)
    if (this.eatAt()) return
    if (this.collide()) return
    for (const m of this.moths) this.moveMoth(m, dt)
    this.collide()
  }

  private get scatterNow() {
    return this.wave < this.spec.waves.length && this.wave % 2 === 0
  }

  private reverseAll() {
    for (const m of this.moths) if (m.mode === 'active') m.dir = opposite(m.dir)
  }

  // ---------- hero ----------

  private moveHero(dt: number) {
    const h = this.hero
    if (h.stall > 0) {
      h.stall -= dt
      return
    }
    const speed = BASE_SPEED * (this.frightT > 0 ? this.spec.heroFright : this.spec.hero)
    let dist = speed * dt

    // reverse at once
    if (h.want !== null && h.want === opposite(h.dir)) {
      h.dir = h.want
      h.want = null
      h.moving = true
    }

    const cx = Math.round(h.x)
    const cy = Math.round(h.y)
    const along = DX[h.dir] ? h.x - cx : h.y - cy // signed offset from nearest centre
    const sgn = DX[h.dir] || DY[h.dir]
    const off = along * sgn // <0: before centre, >0: past it

    // stopped against a wall: start moving if the wish is open
    if (!h.moving) {
      if (h.want !== null && heroOpen(cx + DX[h.want], cy + DY[h.want])) {
        h.dir = h.want
        h.want = null
        h.moving = true
      } else return
    } else if (h.want !== null && h.want !== h.dir && Math.abs(off) <= (off < 0 ? CORNER : PAST)) {
      // forgiving corners: snap round if the wished direction is open from the nearest junction
      if (heroOpen(cx + DX[h.want], cy + DY[h.want])) {
        const snap = Math.abs(off)
        h.x = cx
        h.y = cy
        h.dir = h.want
        h.want = null
        dist = Math.max(0, dist - snap * 0.5)
      }
    }

    const before = dist
    this.advance(h, dist, () => {
      if (h.want !== null && heroOpen(Math.round(h.x) + DX[h.want], Math.round(h.y) + DY[h.want])) {
        h.dir = h.want
        h.want = null
      }
      if (!heroOpen(Math.round(h.x) + DX[h.dir], Math.round(h.y) + DY[h.dir])) {
        h.moving = false
        return false
      }
      return true
    })
    if (h.moving) h.walk += before
  }

  /**
   * Move an actor along its direction, stopping at every tile centre to let `atCentre` turn it.
   * `atCentre` returns false to stop there.
   */
  private advance(a: { x: number; y: number; dir: Dir }, dist: number, atCentre: () => boolean) {
    let guard = 8
    while (dist > EPS && guard--) {
      const horiz = DX[a.dir] !== 0
      const pos = horiz ? a.x : a.y
      if (Math.abs(pos - Math.round(pos)) < EPS) {
        if (horiz) a.x = Math.round(a.x)
        else a.y = Math.round(a.y)
        if (!atCentre()) return
      }
      const p = DX[a.dir] !== 0 ? a.x : a.y
      const s = DX[a.dir] || DY[a.dir]
      const next = s > 0 ? Math.floor(p + EPS) + 1 : Math.ceil(p - EPS) - 1
      const gap = Math.abs(next - p)
      const d = Math.min(gap, dist)
      if (DX[a.dir]) a.x = wrapX(a.x + d * s)
      else a.y += d * s
      dist -= d
    }
  }

  private eatAt(): boolean {
    const h = this.hero
    const tx = Math.round(h.x)
    const ty = Math.round(h.y)
    const i = tx >= 0 && tx < W ? this.pelletIndex.get(ty * W + tx) : undefined
    if (i !== undefined && this.present[i]) {
      this.present[i] = 0
      this.left--
      this.idleT = 0
      this.countDot()
      if (pellets[i].power) {
        this.addScore(50)
        h.stall = 3 / 60
        this.frighten()
        this.emit({ type: 'power', x: tx, y: ty })
      } else {
        this.addScore(10)
        h.stall = 1 / 60
        this.emit({ type: 'pellet', x: tx, y: ty })
      }
      const eaten = this.total - this.left
      if (this.bonusesShown < 2 && eaten >= Math.round(this.total * (this.bonusesShown ? 0.7 : 0.3))) {
        this.bonusesShown++
        this.bonus = { kind: this.spec.bonus, t: 9 + this.rand() }
        this.emit({ type: 'bonusShow' })
      }
      if (this.left === 0) {
        this.bonus = null
        this.setPhase('clear')
        this.emit({ type: 'clear', level: this.level })
        return true
      }
    }
    if (this.bonus && tx === BONUS_SPOT.x && ty === BONUS_SPOT.y) {
      const pts = BONUS_POINTS[this.bonus.kind]
      this.addScore(pts)
      this.collected = [...this.collected, this.bonus.kind].slice(-6)
      this.popups.push({ x: BONUS_SPOT.x, y: BONUS_SPOT.y, points: pts, t: 0 })
      this.bonus = null
      this.emit({ type: 'bonusEat', points: pts })
    }
    return false
  }

  private addScore(n: number) {
    this.score += n
    if (!this.extraGiven && this.score >= EXTRA_LIFE_AT) {
      this.extraGiven = true
      this.lives++
      this.emit({ type: 'extraLife' })
    }
  }

  private frighten() {
    this.reverseAll()
    if (this.spec.fright <= 0) return
    this.frightT = this.spec.fright
    this.combo = 0
    for (const m of this.moths) if (m.mode !== 'eaten' && m.mode !== 'entering') m.fright = true
  }

  // ---------- pen ----------

  private nextInPen(): Moth | undefined {
    return this.moths.find((m) => m.mode === 'pen')
  }

  private countDot() {
    const m = this.nextInPen()
    if (!m) {
      this.afterDeath = false
      return
    }
    if (this.afterDeath) {
      this.deathCount++
      if (this.deathCount >= this.spec.releaseAfterDeath[m.id - 1]) this.release(m)
    } else {
      m.dots++
      if (m.dots >= this.spec.release[m.id - 1]) this.release(m)
    }
  }

  private release(m: Moth) {
    if (m.mode === 'pen') m.mode = 'leaving'
  }

  private checkReleases() {
    if (this.afterDeath) return
    const m = this.nextInPen()
    if (m && m.dots >= this.spec.release[m.id - 1]) this.release(m)
  }

  // ---------- moths ----------

  private mothSpeed(m: Moth): number {
    const s = this.spec
    if (m.mode === 'eaten' || m.mode === 'entering') return BASE_SPEED * 1.75
    if (m.mode === 'pen' || m.mode === 'leaving') return BASE_SPEED * 0.45
    if (inTunnel(Math.round(m.x), Math.round(m.y))) return BASE_SPEED * s.mothTunnel
    if (m.fright) return BASE_SPEED * s.mothFright
    if (m.id === 0 && this.frantic > 0 && !this.allPenned) {
      return BASE_SPEED * (this.frantic === 2 ? s.frantic2 : s.frantic1)
    }
    return BASE_SPEED * s.moth
  }

  /** 0 normal, 1 or 2 when the chaser has turned frantic near the end of a level. */
  get frantic(): 0 | 1 | 2 {
    if (this.spec.franticAt <= 0) return 0
    if (this.left <= Math.floor(this.spec.franticAt / 2)) return 2
    if (this.left <= this.spec.franticAt) return 1
    return 0
  }

  private get allPenned() {
    // after a death the chaser stays calm until the shy moth is out
    return this.afterDeath && this.moths[3].mode === 'pen'
  }

  private moveMoth(m: Moth, dt: number) {
    m.t += dt
    const dist = this.mothSpeed(m) * dt
    switch (m.mode) {
      case 'pen':
        this.checkReleases()
        return
      case 'leaving':
        return this.leavePen(m, dist)
      case 'entering':
        return this.enterPen(m, dist)
      default:
        this.advance(m, dist, () => this.mothTurn(m))
    }
  }

  private leavePen(m: Moth, dist: number) {
    if (Math.abs(m.x - PEN_CENTER.x) > EPS) {
      const s = Math.sign(PEN_CENTER.x - m.x)
      m.dir = s > 0 ? 3 : LEFT
      m.x += s * Math.min(dist, Math.abs(PEN_CENTER.x - m.x))
      return
    }
    m.dir = UP
    m.y -= dist
    if (m.y <= PEN_EXIT.y) {
      m.y = PEN_EXIT.y
      m.mode = 'active'
      m.dir = LEFT
    }
  }

  private enterPen(m: Moth, dist: number) {
    m.dir = DOWN
    m.y += dist
    if (m.y >= PEN_CENTER.y) {
      m.y = PEN_CENTER.y
      m.fright = false
      m.mode = 'leaving'
    }
  }

  /** At a tile centre: pick the next direction. Returns false never (moths always move). */
  private mothTurn(m: Moth): boolean {
    const x = Math.round(m.x)
    const y = Math.round(m.y)
    if (m.mode === 'eaten' && x === PEN_EXIT.x && y === PEN_EXIT.y) {
      m.mode = 'entering'
      return false
    }
    const options: Dir[] = []
    for (const d of [0, 1, 2, 3] as Dir[]) {
      if (d === opposite(m.dir)) continue
      const t = tileAt(x + DX[d], y + DY[d])
      if (t === T.Wall || t === T.Pen) continue
      if (t === T.Door && m.mode !== 'eaten') continue
      if (d === UP && !m.fright && m.mode === 'active' && NO_UP.has(`${x},${y}`)) continue
      options.push(d)
    }
    if (!options.length) {
      m.dir = opposite(m.dir)
      return true
    }
    if (m.fright && m.mode === 'active') {
      m.dir = options[Math.floor(this.rand() * options.length)]
      return true
    }
    const [tx, ty] = this.target(m)
    let best = options[0]
    let bestD = Infinity
    for (const d of options) {
      const dx = x + DX[d] - tx
      const dy = y + DY[d] - ty
      const dd = dx * dx + dy * dy
      if (dd < bestD) {
        bestD = dd
        best = d
      }
    }
    m.dir = best
    return true
  }

  /** Where each moth is heading right now. */
  target(m: Moth): [number, number] {
    if (m.mode === 'eaten') return [PEN_EXIT.x, PEN_EXIT.y]
    const h = this.hero
    const hx = Math.round(h.x)
    const hy = Math.round(h.y)
    const chaseFrantic = m.id === 0 && this.frantic > 0 && !this.allPenned
    if (this.scatterNow && !chaseFrantic) return SCATTER[m.id]
    switch (m.id) {
      case 0:
        return [hx, hy]
      case 1:
        return [hx + DX[h.dir] * 3, hy + DY[h.dir] * 3]
      case 2: {
        const c = this.moths[0]
        const px = hx + DX[h.dir] * 2
        const py = hy + DY[h.dir] * 2
        return [px * 2 - Math.round(c.x), py * 2 - Math.round(c.y)]
      }
      case 3: {
        const dx = m.x - h.x
        const dy = m.y - h.y
        return dx * dx + dy * dy > 36 ? [hx, hy] : SCATTER[3]
      }
    }
  }

  // ---------- collisions ----------

  private collide(): boolean {
    const h = this.hero
    for (const m of this.moths) {
      if (m.mode !== 'active') continue
      const hit = m.fright ? 0.55 : this.spec.hit
      if (Math.abs(m.x - h.x) > hit || Math.abs(m.y - h.y) > hit) continue
      if (m.fright) {
        const pts = 200 << this.combo
        this.combo = Math.min(this.combo + 1, 3)
        this.addScore(pts)
        m.fright = false
        m.mode = 'eaten'
        this.popups.push({ x: m.x, y: m.y, points: pts, t: 0 })
        this.setPhase('eatpause')
        this.emit({ type: 'eatMoth', points: pts, combo: this.combo })
        return true
      }
      this.bonus = null
      this.setPhase('dying')
      this.emit({ type: 'death' })
      return true
    }
    return false
  }

  private afterDying() {
    this.lives--
    if (this.lives <= 0) {
      this.setPhase('over')
      this.emit({ type: 'over', score: this.score, level: this.level })
      return
    }
    this.emit({ type: 'lifeLost', lives: this.lives })
    this.resetActors()
    this.afterDeath = true
    this.deathCount = 0
    this.setPhase('ready', 1.8)
  }

  /** For tests: seeded randomness. */
  seed(r: () => number) {
    this.rand = r
  }
}

export { DOOR }
