import { expect, it } from 'vitest'
import { MAX_VOICE_BYTES, VOICE_RATE, packVoice, stampVoice, toVoice, unpackVoice, voiceSeat, voiceSeconds } from './voice'

const tone = (s: number, rate: number, loud = 0.5) => Float32Array.from({ length: s * rate }, (_, i) => loud * Math.sin((i / rate) * 2 * Math.PI * 300))

it('sounds the same after the trip', () => {
  const a = tone(1, VOICE_RATE)
  const b = unpackVoice(packVoice(a))
  expect(b).toHaveLength(a.length)
  let err = 0
  let all = 0
  for (let i = 0; i < a.length; i++) (err += (a[i] - b[i]) ** 2), (all += a[i] ** 2)
  expect(10 * Math.log10(all / err)).toBeGreaterThan(25) // dB
})
it('never grows past ten seconds', () => {
  expect(packVoice(tone(14, VOICE_RATE))).toHaveLength(MAX_VOICE_BYTES)
  expect(toVoice(tone(14, 48000), 48000)).toHaveLength(10 * VOICE_RATE)
  expect(voiceSeconds(MAX_VOICE_BYTES)).toBe(10)
})
it('lifts a quiet recording and leaves silence alone', () => {
  expect(Math.max(...toVoice(tone(1, 44100, 0.2), 44100))).toBeCloseTo(0.9, 1)
  expect(Math.max(...toVoice(new Float32Array(48000), 48000))).toBe(0)
})
it('the room marks who sent it, and drops anything else', () => {
  const clip = packVoice(tone(2, VOICE_RATE))
  clip[1] = 3 // pretending to be someone else
  expect(voiceSeat(stampVoice(clip, 1)!)).toBe(1)
  expect(stampVoice(clip.buffer, 0)).toHaveLength(clip.length)
  expect(stampVoice(new Uint8Array(20), 0)).toBeNull()
  expect(stampVoice(clip.slice(0, 500), 0)).toBeNull()
  expect(stampVoice(new Uint8Array(MAX_VOICE_BYTES + 1).fill(1), 0)).toBeNull()
})
