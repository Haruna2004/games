// All sound is synthesised with Web Audio: no files to download, works offline.
// Palette: needle ticks through cloth, wooden button clacks, scissor snips and a music box.
import { settings } from './settings'

let ac: AudioContext | null = null
let master: GainNode | null = null
let noise: AudioBuffer | null = null

function ctx(): AudioContext | null {
  if (!ac) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AC) return null
    ac = new AC({ latencyHint: 'interactive' })
    master = ac.createGain()
    master.gain.value = 0.7
    // a gentle compressor keeps stacked sounds from clipping on phone speakers
    const comp = ac.createDynamicsCompressor()
    comp.threshold.value = -14
    comp.ratio.value = 4
    master.connect(comp).connect(ac.destination)
    noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate)
    const d = noise.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  }
  if (ac.state === 'suspended') void ac.resume()
  return ac
}

/** Call on the first tap: browsers only allow sound after a gesture. */
export function unlockAudio() {
  const c = ctx()
  if (!c) return
  // a silent blip fully unlocks iOS
  const o = c.createOscillator()
  const g = c.createGain()
  g.gain.value = 0
  o.connect(g).connect(c.destination)
  o.start()
  o.stop(c.currentTime + 0.01)
}

export function suspendAudio() {
  if (ac && ac.state === 'running') void ac.suspend()
}

const on = () => settings().sound && ctx() !== null

function env(g: GainNode, t: number, peak: number, attack: number, decay: number) {
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(peak, t + attack)
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay)
}

function tone(freq: number, at: number, dur: number, vol: number, type: OscillatorType = 'sine', glideTo?: number) {
  const c = ac!
  const o = c.createOscillator()
  const g = c.createGain()
  o.type = type
  o.frequency.setValueAtTime(freq, at)
  if (glideTo) o.frequency.exponentialRampToValueAtTime(glideTo, at + dur)
  env(g, at, vol, 0.004, dur)
  o.connect(g).connect(master!)
  o.start(at)
  o.stop(at + dur + 0.05)
}

function hiss(at: number, dur: number, vol: number, freq: number, q = 1.2, sweepTo?: number) {
  const c = ac!
  const s = c.createBufferSource()
  s.buffer = noise
  s.playbackRate.value = 0.8 + Math.random() * 0.4
  const f = c.createBiquadFilter()
  f.type = 'bandpass'
  f.frequency.setValueAtTime(freq, at)
  if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, at + dur)
  f.Q.value = q
  const g = c.createGain()
  env(g, at, vol, 0.002, dur)
  s.connect(f).connect(g).connect(master!)
  s.start(at, Math.random() * 0.5)
  s.stop(at + dur + 0.05)
}

/** Music box note: a sine with a faint octave, long soft decay. */
function bell(freq: number, at: number, vol = 0.18, dur = 0.9) {
  tone(freq, at, dur, vol)
  tone(freq * 2, at, dur * 0.5, vol * 0.25)
  tone(freq * 3.01, at, dur * 0.2, vol * 0.08)
}

const N = (semis: number) => 523.25 * Math.pow(2, semis / 12) // from C5

let chompAlt = false
let lastChomp = 0
export function sfxPellet() {
  if (!on()) return
  const t = ac!.currentTime
  if (t - lastChomp < 0.05) return
  lastChomp = t
  chompAlt = !chompAlt
  // the needle going in, then the thread pulling through
  hiss(t, 0.025, 0.22, chompAlt ? 3200 : 2500, 2.5)
  tone(chompAlt ? 440 : 392, t, 0.05, 0.05, 'triangle', chompAlt ? 330 : 300)
}

export function sfxPower() {
  if (!on()) return
  const t = ac!.currentTime
  tone(1250, t, 0.04, 0.22, 'sine', 900)
  tone(1100, t + 0.06, 0.05, 0.18, 'sine', 800)
  hiss(t, 0.03, 0.2, 4000, 3)
  tone(220, t + 0.08, 0.5, 0.06, 'triangle', 440)
}

export function sfxEatMoth(combo: number) {
  if (!on()) return
  const t = ac!.currentTime
  // scissors: two bright snips
  hiss(t, 0.035, 0.32, 5200, 4)
  hiss(t + 0.07, 0.04, 0.3, 4400, 4)
  bell(N(7 + combo * 2), t + 0.05, 0.16, 0.6)
}

export function sfxBonus() {
  if (!on()) return
  const t = ac!.currentTime
  ;[0, 4, 7, 12].forEach((s, i) => bell(N(s + 5), t + i * 0.07, 0.13, 0.7))
}

export function sfxExtraLife() {
  if (!on()) return
  const t = ac!.currentTime
  ;[12, 7, 12, 16].forEach((s, i) => bell(N(s), t + i * 0.11, 0.15, 0.9))
}

export function sfxDeath() {
  if (!on()) return
  const t = ac!.currentTime + 0.4
  // the thread zipping out of the cloth
  hiss(t, 1.1, 0.16, 2600, 1.6, 260)
  ;[12, 10, 7, 5, 3, 0, -2, -5].forEach((s, i) => tone(N(s) / 2, t + i * 0.12, 0.25, 0.08, 'triangle'))
}

export function sfxClear() {
  if (!on()) return
  const t = ac!.currentTime
  for (let i = 0; i < 14; i++) hiss(t + i * 0.1, 0.02, 0.12, 2400 + i * 140, 2.5)
  ;[0, 4, 7, 12, 16].forEach((s, i) => bell(N(s), t + 1.5 + i * 0.09, 0.13, 1.1))
}

export function sfxTap() {
  if (!on()) return
  const t = ac!.currentTime
  hiss(t, 0.02, 0.12, 2800, 3)
}

/** Opening tune, about 3.4 seconds: a short original music-box phrase. */
export function sfxStart() {
  if (!on()) return
  const t = ac!.currentTime + 0.05
  const beat = 0.19
  const melody: [number, number][] = [
    [4, 0], [7, 1], [9, 2], [7, 3], [4, 4], [2, 5], [0, 6], [2, 7],
    [4, 8], [7, 9], [12, 10], [11, 11], [9, 12], [7, 13.5], [12, 15],
  ]
  for (const [s, b] of melody) bell(N(s), t + b * beat, 0.15, 0.8)
  const bass: [number, number][] = [[-12, 0], [-5, 2], [-12, 4], [-7, 6], [-12, 8], [-5, 10], [-8, 12], [-12, 15]]
  for (const [s, b] of bass) bell(N(s), t + b * beat, 0.09, 1.0)
}

// soft wing flutter while moths are frightened
let flutter: { o: OscillatorNode; lfo: OscillatorNode; g: GainNode } | null = null
export function flutterOn() {
  if (!on() || flutter) return
  const c = ac!
  const o = c.createOscillator()
  o.type = 'triangle'
  o.frequency.value = 196
  const lfo = c.createOscillator()
  lfo.frequency.value = 9
  const depth = c.createGain()
  depth.gain.value = 0.025
  const g = c.createGain()
  g.gain.value = 0
  g.gain.setTargetAtTime(0.03, c.currentTime, 0.1)
  lfo.connect(depth).connect(g.gain)
  o.connect(g).connect(master!)
  o.start()
  lfo.start()
  flutter = { o, lfo, g }
}
export function flutterOff() {
  if (!flutter || !ac) return
  const f = flutter
  flutter = null
  f.g.gain.setTargetAtTime(0, ac.currentTime, 0.08)
  f.o.stop(ac.currentTime + 0.4)
  f.lfo.stop(ac.currentTime + 0.4)
}

export function haptic(p: number | number[]) {
  if (settings().haptics) navigator.vibrate?.(p)
}
