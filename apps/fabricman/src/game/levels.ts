// Per-level tuning for both difficulties. Speeds are fractions of BASE_SPEED (tiles per second).
export const BASE_SPEED = 7.6

export type Difficulty = 'relaxed' | 'classic'

export interface LevelSpec {
  hero: number
  heroFright: number
  moth: number
  mothTunnel: number
  mothFright: number
  /** Chaser speeds up ("frantic") when this many pellets remain, then again at half. 0 = never. */
  franticAt: number
  frantic1: number
  frantic2: number
  /** Seconds moths stay frightened, and how many seconds of that they blink. */
  fright: number
  blink: number
  /** Scatter / chase wave lengths in seconds, alternating, starting with scatter. Last chase is endless. */
  waves: number[]
  bonus: BonusKind
  /** Pellets eaten before each moth leaves the pen (ambusher, flanker, shy). */
  release: [number, number, number]
  /** Same, counted together after losing a life. */
  releaseAfterDeath: [number, number, number]
  /** Seconds without eating before the next moth is let out anyway. */
  idleRelease: number
  /** How close (tiles, per axis) a moth must get to catch the hero. */
  hit: number
}

export type BonusKind = 'spool' | 'thimble' | 'pincushion' | 'scissors' | 'tape' | 'goldthimble'

export const BONUS_POINTS: Record<BonusKind, number> = {
  spool: 100,
  thimble: 300,
  pincushion: 500,
  scissors: 700,
  tape: 1000,
  goldthimble: 2000,
}

const BONUS_BY_LEVEL: BonusKind[] = ['spool', 'thimble', 'pincushion', 'pincushion', 'scissors', 'scissors', 'tape', 'tape']
const bonusFor = (n: number) => BONUS_BY_LEVEL[n - 1] ?? 'goldthimble'
const blinkFor = (fright: number) => Math.min(fright, fright <= 1 ? 0.8 : 1.8)

/** Arcade-strength tuning. */
function classic(n: number): LevelSpec {
  const early = n === 1
  const mid = n >= 2 && n <= 4
  const fright = [6, 5, 4, 3, 2, 5, 2, 2, 1, 5, 2, 1, 1, 3, 1, 1, 0, 1][n - 1] ?? 0
  return {
    hero: early ? 0.8 : mid ? 0.9 : n <= 20 ? 1 : 0.9,
    heroFright: early ? 0.9 : mid ? 0.95 : 1,
    moth: early ? 0.75 : mid ? 0.85 : 0.95,
    mothTunnel: early ? 0.4 : mid ? 0.45 : 0.5,
    mothFright: early ? 0.5 : mid ? 0.55 : 0.6,
    franticAt: early ? 20 : mid ? 30 : Math.min(80, 40 + (n - 5) * 5),
    frantic1: early ? 0.8 : mid ? 0.9 : 1,
    frantic2: early ? 0.85 : mid ? 0.95 : 1.05,
    fright,
    blink: blinkFor(fright),
    waves: early ? [7, 20, 7, 20, 5, 20, 5] : mid ? [7, 20, 7, 20, 5, 1033, 1 / 60] : [5, 20, 5, 20, 5, 1037, 1 / 60],
    bonus: bonusFor(n),
    release: n === 1 ? [0, 30, 60] : n === 2 ? [0, 0, 50] : [0, 0, 0],
    releaseAfterDeath: [7, 17, 32],
    idleRelease: n < 5 ? 4 : 3,
    hit: 0.5,
  }
}

/** Default: a clear speed edge for the hero, a slow ramp, moths let out gradually, fair catches. */
function relaxed(n: number): LevelSpec {
  const ramp = (values: number[]) => values[Math.min(n, values.length) - 1]
  // never shorter than the arcade's own value for that level
  const fright = Math.max(ramp([8, 7, 6, 6, 5, 5, 4, 4, 3, 3, 3, 2]), classic(n).fright)
  return {
    hero: ramp([0.9, 0.92, 0.94, 0.96, 0.98, 1]),
    heroFright: 1,
    moth: ramp([0.64, 0.68, 0.72, 0.76, 0.8, 0.83, 0.86, 0.88, 0.9]),
    mothTunnel: ramp([0.38, 0.4, 0.42, 0.44, 0.46, 0.48]),
    mothFright: ramp([0.45, 0.47, 0.5, 0.52, 0.55]),
    franticAt: ramp([0, 11, 14, 17, 22, 28, 34]),
    frantic1: ramp([0.7, 0.74, 0.78, 0.82, 0.86, 0.9, 0.94]),
    frantic2: ramp([0.72, 0.78, 0.82, 0.86, 0.9, 0.94, 0.97]),
    fright,
    blink: blinkFor(fright),
    waves: n <= 2 ? [9, 15, 9, 15, 7, 20, 7] : n <= 4 ? [7, 20, 7, 20, 5, 20, 5] : [6, 20, 5, 20, 5, 1037, 1 / 60],
    bonus: bonusFor(n),
    release: (n === 1 ? [0, 45, 95] : n === 2 ? [0, 28, 75] : n === 3 ? [0, 14, 50] : [0, 0, 20]) as [number, number, number],
    releaseAfterDeath: [10, 26, 48],
    idleRelease: n <= 2 ? 6 : n <= 4 ? 5 : 4,
    hit: 0.42,
  }
}

export function level(n: number, d: Difficulty = 'relaxed'): LevelSpec {
  return d === 'classic' ? classic(n) : relaxed(n)
}

export const EXTRA_LIFE_AT = 10_000
export const START_LIVES = 3
