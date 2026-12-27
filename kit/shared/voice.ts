// Voice notes: short clips sent straight through the room and never stored.
// Every browser records in its own format, and not all can play each other's, so clips travel as
// plain 4-bit sound (IMA ADPCM, 12 kHz, mono): 6 KB a second, and nothing for a player to parse but numbers.
export const VOICE_RATE = 12_000
export const VOICE_MAX_S = 10
export const VOICE_MIN_S = 0.4
const BYTES_PER_S = VOICE_RATE / 2

// A binary message: [version][seat][sound...]. The room fills in the seat.
const VERSION = 1
export const VOICE_HEAD = 2
export const MAX_VOICE_BYTES = VOICE_HEAD + VOICE_MAX_S * BYTES_PER_S

export const voiceSeconds = (bytes: number) => Math.max(1, Math.round((bytes - VOICE_HEAD) / BYTES_PER_S))

/** What the room passes on: the same clip, marked with who really sent it. Null if it isn't one. */
export function stampVoice(raw: ArrayBuffer | ArrayBufferView, seat: number): Uint8Array | null {
  const b = ArrayBuffer.isView(raw) ? new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength).slice() : new Uint8Array(raw).slice()
  if (b[0] !== VERSION || b.length > MAX_VOICE_BYTES || b.length < VOICE_HEAD + VOICE_MIN_S * BYTES_PER_S) return null
  b[1] = seat
  return b
}
export const voiceSeat = (b: Uint8Array) => (b[0] === VERSION && b.length > VOICE_HEAD ? b[1] : null)

const STEPS = [
  7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118, 130, 143, 157, 173, 190, 209, 230,
  253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327,
  3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767,
]
const SHIFT = [-1, -1, -1, -1, 2, 4, 6, 8]
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

/** Follows the sound a step at a time; both ends run the same follower. */
function follower() {
  let at = 0
  let step = 0
  return {
    at: () => at,
    size: () => STEPS[step],
    move(code: number) {
      const size = STEPS[step]
      const d = (size >> 3) + (code & 4 ? size : 0) + (code & 2 ? size >> 1 : 0) + (code & 1 ? size >> 2 : 0)
      at = clamp(code & 8 ? at - d : at + d, -32768, 32767)
      step = clamp(step + SHIFT[code & 7], 0, STEPS.length - 1)
      return at
    },
  }
}

/** Sound at VOICE_RATE, -1 to 1, as a message ready to send. */
export function packVoice(sound: Float32Array): Uint8Array<ArrayBuffer> {
  const n = Math.min(sound.length, VOICE_MAX_S * VOICE_RATE) & ~1
  const out = new Uint8Array(VOICE_HEAD + n / 2)
  out[0] = VERSION
  const f = follower()
  for (let i = 0; i < n; i++) {
    const diff = Math.round(clamp(sound[i], -1, 1) * 32767) - f.at()
    const code = Math.min(7, Math.floor((Math.abs(diff) * 4) / f.size())) | (diff < 0 ? 8 : 0)
    f.move(code)
    out[VOICE_HEAD + (i >> 1)] |= i & 1 ? code << 4 : code
  }
  return out
}
export function unpackVoice(b: Uint8Array): Float32Array<ArrayBuffer> {
  const out = new Float32Array((b.length - VOICE_HEAD) * 2)
  const f = follower()
  for (let i = 0; i < out.length; i++) out[i] = f.move((b[VOICE_HEAD + (i >> 1)] >> (i & 1 ? 4 : 0)) & 15) / 32768
  return out
}

/** Any recording, brought to VOICE_RATE and a good volume. */
export function toVoice(sound: Float32Array, rate: number): Float32Array {
  const step = rate / VOICE_RATE
  const out = new Float32Array(Math.min(Math.floor(sound.length / step), VOICE_MAX_S * VOICE_RATE))
  let peak = 0
  for (let i = 0; i < out.length; i++) {
    const from = Math.floor(i * step)
    const to = Math.max(from + 1, Math.floor((i + 1) * step))
    let sum = 0
    for (let j = from; j < to; j++) sum += sound[j]
    out[i] = sum / (to - from)
    peak = Math.max(peak, Math.abs(out[i]))
  }
  const gain = peak > 0 ? Math.min(8, 0.9 / peak) : 1 // quiet phones get louder, silence stays silent
  return out.map((v) => v * gain)
}
