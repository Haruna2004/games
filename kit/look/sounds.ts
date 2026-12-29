// Sounds made from scratch: what each material does when it's touched, and the same material playing a tune.
import type { SoundName } from '../lib/sound'
import { rng } from '../render/thread'
import type { LookId } from './types'

export const RATE = 44100
type Buf = Float32Array

/** Adds a ringing note: frequency, loudness, and how long it takes to fade. `slide` bends it as it goes. */
function ring(b: Buf, at: number, f: number, amp: number, fade: number, slide = 0, attack = 0.0008) {
  const from = Math.round(at * RATE)
  const n = Math.min(b.length - from, Math.round(fade * RATE * 7))
  let p = 0
  for (let i = 0; i < n; i++) {
    const t = i / RATE
    p += (2 * Math.PI * f * (1 + slide * (1 - Math.exp(-t / fade)))) / RATE
    b[from + i] += amp * Math.min(1, t / attack) * Math.exp(-t / fade) * Math.sin(p)
  }
}

/** Adds a breath of noise between two pitches, shaped by `env`. */
function hiss(b: Buf, at: number, len: number, low: number, high: number, amp: number, env: (t: number) => number, rand: () => number) {
  const from = Math.round(at * RATE)
  const n = Math.min(b.length - from, Math.round(len * RATE))
  const [kl, kh] = [low, high].map((f) => 1 - Math.exp((-2 * Math.PI * f) / RATE))
  let [a1, a2, c1, c2] = [0, 0, 0, 0]
  for (let i = 0; i < n; i++) {
    const x = rand() * 2 - 1
    a1 += (x - a1) * kh
    a2 += (a1 - a2) * kh // everything above `high` gone
    c1 += (a2 - c1) * kl
    c2 += (c1 - c2) * kl // and below `low`
    b[from + i] += (a2 - c2) * amp * env(i / n)
  }
}
const fall = (k: number) => (t: number) => Math.exp(-t * k)
const swell = (t: number) => Math.sin(Math.PI * t) ** 1.5

interface Voice {
  /** Something set down. `v` is how hard, `f` how big (higher is smaller). */
  hit(b: Buf, at: number, f: number, v: number, rand: () => number): void
  note(b: Buf, at: number, f: number, v: number, rand: () => number): void
  /** Taken away: cut, torn, popped. */
  snip(b: Buf, rand: () => number): void
  key: number // the tune's home note
  slow?: number
  echo?: number
}

const VOICES: Record<LookId, Voice> = {
  // a block on a table, and a marimba
  wood: {
    key: 392,
    hit(b, at, f, v, r) {
      ring(b, at, 210 * f, 0.9 * v, 0.03)
      ring(b, at, 560 * f, 0.7 * v, 0.02)
      ring(b, at, 1330 * f, 0.34 * v, 0.009)
      ring(b, at, 2480 * f, 0.16 * v, 0.005)
      hiss(b, at, 0.012, 400, 4200, 0.9 * v, fall(7), r)
    },
    note(b, at, f, v, r) {
      ring(b, at, f, 0.8 * v, 0.24)
      ring(b, at, f * 3.93, 0.26 * v, 0.06)
      ring(b, at, f * 9.2, 0.09 * v, 0.018)
      hiss(b, at, 0.008, 300, 3000, 0.4 * v, fall(6), r)
    },
    snip(b, r) {
      // a twig giving way
      for (const [t, v] of [[0, 0.35], [0.035, 0.5], [0.06, 1]]) {
        hiss(b, t, 0.03, 700, 6000, 1.6 * v, fall(9), r)
        ring(b, t, 880 + r() * 300, 0.5 * v, 0.008)
        ring(b, t, 1900, 0.3 * v, 0.005)
      }
    },
  },
  // a brick clicking home, and a toy piano
  plastic: {
    key: 587,
    hit(b, at, f, v, r) {
      ring(b, at, 980 * f, 0.55 * v, 0.012)
      ring(b, at, 2350 * f, 0.6 * v, 0.007)
      ring(b, at, 4100 * f, 0.36 * v, 0.004)
      hiss(b, at, 0.006, 2000, 9000, 1.1 * v, fall(6), r)
      // it seats a moment after it touches
      ring(b, at + 0.021, 1420 * f, 0.4 * v, 0.008)
      hiss(b, at + 0.021, 0.004, 2500, 9000, 0.6 * v, fall(6), r)
    },
    note(b, at, f, v, r) {
      ring(b, at, f, 0.6 * v, 0.13)
      ring(b, at, f * 2.02, 0.34 * v, 0.09)
      ring(b, at, f * 5.3, 0.2 * v, 0.028)
      hiss(b, at, 0.004, 2500, 8000, 0.5 * v, fall(6), r)
    },
    snip(b, r) {
      ring(b, 0, 640, 0.9, 0.03, 0.9)
      hiss(b, 0, 0.007, 1500, 9000, 1.2, fall(6), r)
      ring(b, 0.05, 2900, 0.3, 0.007)
    },
  },
  // a card laid flat, and strings plucked through a page
  paper: {
    key: 330,
    slow: 1.1,
    hit(b, at, f, v, r) {
      ring(b, at, 118 * f, 0.5 * v, 0.022)
      hiss(b, at, 0.075, 900, 5200, 2.3 * v, (t) => Math.exp(-t * 6) * (0.65 + 0.35 * Math.sin(t * 46)), r)
      hiss(b, at + 0.03, 0.05, 2600, 9000, 0.7 * v, fall(5), r)
    },
    note(b, at, f, v, r) {
      for (let k = 1; k < 7; k++) ring(b, at, f * k, (0.62 * v) / k ** 1.4, 0.15 / k ** 0.7)
      hiss(b, at, 0.05, 1600, 6000, 0.8 * v, fall(7), r)
    },
    snip(b, r) {
      // a tear: lots of little rips, getting quicker
      let t = 0
      while (t < 0.24) {
        hiss(b, t, 0.014, 1300, 7500, 2 + r() * 1.4, fall(4), r)
        t += 0.017 * (1.25 - t * 3) * (0.6 + r() * 0.8)
      }
      hiss(b, 0, 0.27, 900, 5000, 0.8, swell, r)
    },
  },
  // a coin on a plate, and small bells
  metal: {
    key: 523,
    slow: 1.15,
    hit(b, at, f, v, r) {
      const clink = (t: number, k: number) => {
        ring(b, t, 1870 * f, 0.4 * k, 0.12)
        ring(b, t, 3130 * f, 0.34 * k, 0.1)
        ring(b, t, 5210 * f, 0.24 * k, 0.06)
        ring(b, t, 7740 * f, 0.13 * k, 0.03)
        hiss(b, t, 0.003, 3000, 11000, 0.9 * k, fall(4), r)
      }
      ring(b, at, 262 * f, 0.4 * v, 0.03)
      clink(at, v)
      clink(at + 0.052, v * 0.4)
      clink(at + 0.083, v * 0.17)
    },
    note(b, at, f, v, r) {
      ring(b, at, f, 0.5 * v, 0.6)
      ring(b, at, f * 1.003, 0.2 * v, 0.55) // a slow shimmer
      ring(b, at, f * 2.756, 0.28 * v, 0.28)
      ring(b, at, f * 5.404, 0.16 * v, 0.12)
      ring(b, at, f * 8.933, 0.07 * v, 0.05)
      hiss(b, at, 0.003, 3000, 9000, 0.5 * v, fall(4), r)
    },
    snip(b, r) {
      hiss(b, 0, 0.1, 3200, 11000, 1.3, swell, r)
      for (const [f, a] of [[2650, 0.5], [4180, 0.4], [6420, 0.2]]) ring(b, 0.085, f, a, 0.11)
      hiss(b, 0.085, 0.004, 3000, 11000, 1, fall(4), r)
    },
  },
  // drops in a pool: a bubble's note climbs as it closes
  water: {
    key: 440,
    slow: 1.1,
    echo: 0.32,
    hit(b, at, f, v, r) {
      hiss(b, at, 0.05, 500, 3200, 0.55 * v, fall(7), r)
      ring(b, at + 0.012, 430 * f, 0.9 * v, 0.045, 1.05, 0.004)
      ring(b, at + 0.07, 900 * f, 0.3 * v, 0.022, 0.8, 0.003)
    },
    note(b, at, f, v) {
      ring(b, at, f * 0.9, 0.8 * v, 0.17, 0.11, 0.006)
      ring(b, at, f * 1.8, 0.16 * v, 0.07, 0.11, 0.006)
      ring(b, at + 0.055, f * 2, 0.12 * v, 0.03, 0.4, 0.003)
    },
    snip(b, r) {
      hiss(b, 0, 0.26, 700, 5200, 1.5, (t) => Math.exp(-t * 5) * Math.min(1, t * 24), r)
      for (let i = 0; i < 6; i++) ring(b, 0.03 + r() * 0.17, 480 + r() * 900, 0.32, 0.018 + r() * 0.02, 0.9, 0.003)
    },
  },
}

const step = (n: number) => 2 ** (n / 12)
type Tune = [at: number, semitones: number, loud: number][]
const TUNES: Partial<Record<SoundName, Tune>> = {
  win: [[0, 0, 0.8], [0.095, 4, 0.85], [0.19, 7, 0.9], [0.285, 12, 1], [0.44, 7, 0.5], [0.44, 16, 0.85]],
  lose: [[0, 3, 0.8], [0.17, -2, 0.75], [0.36, -5, 0.8]],
  draw: [[0, 0, 0.8], [0.15, 0, 0.55], [0.15, 7, 0.5]],
  react: [[0, 12, 0.7], [0.07, 19, 0.75]],
}
const LENGTH: Record<SoundName, number> = { drop: 0.55, tick: 0.12, tap: 0.2, win: 2.1, lose: 1.6, draw: 1.4, snip: 0.6, undo: 0.4, react: 0.9 }
const LOUD: Record<SoundName, number> = { drop: 0.62, tick: 0.2, tap: 0.3, win: 0.55, lose: 0.45, draw: 0.45, snip: 0.45, undo: 0.34, react: 0.42 }

/** Different takes of the ones you hear most. */
export const takes = (name: SoundName) => (name === 'drop' ? 3 : 1)

export function makeSound(id: LookId, name: SoundName, take = 0): Buf {
  const voice = VOICES[id]
  const rand = rng(name.length * 31 + take * 7 + 5)
  const b = new Float32Array(Math.round(LENGTH[name] * RATE))
  const tune = TUNES[name]
  if (tune) for (const [at, n, v] of tune) voice.note(b, at * (voice.slow ?? 1), voice.key * step(n), v, rand)
  else if (name === 'snip') voice.snip(b, rand)
  else if (name === 'drop') voice.hit(b, 0, [1, 0.94, 1.07][take], 1, rand)
  else if (name === 'tap') voice.hit(b, 0, 1.5, 0.6, rand)
  else if (name === 'tick') voice.hit(b, 0, 2.1, 0.4, rand)
  else {
    // undo: the piece again, backwards
    voice.hit(b, 0, 1.15, 0.8, rand)
    const n = Math.round(0.16 * RATE)
    b.copyWithin(0, 0, n)
    b.subarray(0, n).reverse()
    b.fill(0, n)
    voice.hit(b, 0.16, 1.3, 0.35, rand)
  }
  if (voice.echo) {
    const d = Math.round(0.11 * RATE)
    for (let i = d; i < b.length; i++) b[i] += b[i - d] * voice.echo
  }
  let top = 0
  for (const x of b) top = Math.max(top, Math.abs(x))
  const k = top ? LOUD[name] / top : 0
  const tail = Math.round(0.02 * RATE)
  for (let i = 0; i < b.length; i++) b[i] *= k * Math.min(1, (b.length - i) / tail)
  return b
}
