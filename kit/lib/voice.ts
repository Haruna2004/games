// Recording and playing voice notes in the browser.
import { VOICE_MIN_S, VOICE_RATE, packVoice, toVoice, unpackVoice } from '../shared/voice'
import { audio } from './sound'

export const canRecord = () => !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined'

export interface Recording {
  /** The finished clip, or null if there was nothing to hear. */
  stop: () => Promise<Uint8Array<ArrayBuffer> | null>
  cancel: () => void
}

/** Starts listening. Rejects if the player says no to the microphone. */
export async function record(): Promise<Recording> {
  const ctx = audio() // made during the tap, or phones keep it silent
  const mic = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
  const off = () => mic.getTracks().forEach((t) => t.stop())
  try {
    const rec = new MediaRecorder(mic, { audioBitsPerSecond: 48_000 })
    const parts: Blob[] = []
    rec.ondataavailable = (e) => parts.push(e.data)
    const done = new Promise<void>((ok) => (rec.onstop = () => ok()))
    rec.start()
    const end = () => {
      if (rec.state !== 'inactive') rec.stop()
      return done.finally(off)
    }
    return {
      async stop() {
        await end()
        if (!ctx) return null
        const sound = await ctx.decodeAudioData(await new Blob(parts, { type: rec.mimeType }).arrayBuffer())
        const voice = toVoice(sound.getChannelData(0), sound.sampleRate)
        return voice.length < VOICE_MIN_S * VOICE_RATE ? null : packVoice(voice)
      },
      cancel: () => void end(),
    }
  } catch (e) {
    off() // never leave the microphone on
    throw e
  }
}

/** Plays a clip; `onEnd` also runs if it's stopped. */
export function playVoice(clip: Uint8Array, onEnd: () => void): () => void {
  const ctx = audio()
  const sound = unpackVoice(clip)
  if (!ctx || !sound.length) {
    onEnd()
    return () => {}
  }
  const buf = ctx.createBuffer(1, sound.length, VOICE_RATE)
  buf.copyToChannel(sound, 0)
  const src = ctx.createBufferSource()
  src.buffer = buf
  src.connect(ctx.destination)
  src.onended = onEnd
  src.start()
  return () => src.stop()
}
