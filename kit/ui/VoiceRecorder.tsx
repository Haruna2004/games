// Records a voice note inside the chat sheet: tap to start, tap Send. It stops by itself at the limit.
import { useEffect, useRef, useState } from 'react'
import { record, type Recording } from '../lib/voice'
import { VOICE_MAX_S } from '../shared/voice'
import './Voice.css'

interface Props {
  onSend: (clip: Uint8Array<ArrayBuffer>) => void
  onCancel: (why?: string) => void
}

export function VoiceRecorder({ onSend, onCancel }: Props) {
  const rec = useRef<Recording | null>(null)
  const clip = useRef<ReturnType<Recording['stop']> | null>(null)
  const [secs, setSecs] = useState<number | null>(null) // null until the microphone is on
  const [busy, setBusy] = useState(false)
  const full = secs !== null && secs >= VOICE_MAX_S

  useEffect(() => {
    let gone = false
    let timer: ReturnType<typeof setInterval> | undefined
    record().then(
      (r) => {
        if (gone) return r.cancel()
        rec.current = r
        const from = Date.now()
        setSecs(0)
        timer = setInterval(() => {
          const s = Math.min(VOICE_MAX_S, Math.floor((Date.now() - from) / 1000))
          setSecs(s)
          if (s < VOICE_MAX_S) return
          clearInterval(timer)
          clip.current = r.stop() // the microphone goes off; Send is still theirs to tap
          clip.current.catch(() => {})
        }, 200)
      },
      (e: Error) => !gone && onCancel(e.name === 'NotAllowedError' ? 'Your browser is blocking the microphone. Allow it in the site settings, then try again.' : "Couldn't reach a microphone."),
    )
    return () => {
      gone = true
      clearInterval(timer)
      if (!clip.current) rec.current?.cancel()
    }
  }, [])

  const send = async () => {
    if (!rec.current || busy) return
    setBusy(true)
    try {
      const c = await (clip.current ??= rec.current.stop())
      if (c) onSend(c)
      else onCancel('That was too short. Try again.')
    } catch {
      onCancel("That recording didn't work. Try again.")
    }
  }

  return (
    <div className="recording">
      <div className="recording-row" role="timer">
        {secs === null ? (
          <span className="field-note">Allow the microphone to start</span>
        ) : (
          <>
            {!full && (
              <span className="voice-bars" aria-hidden>
                {[16, 30, 22, 38, 26, 34, 18].map((h, i) => (
                  <i key={i} style={{ height: h, animationDelay: `${i * -0.13}s` }} />
                ))}
              </span>
            )}
            0:{String(secs).padStart(2, '0')}
          </>
        )}
      </div>
      <div className="recording-left" aria-hidden>
        {secs !== null && <i style={{ animationDuration: `${VOICE_MAX_S}s` }} />}
      </div>
      <div className="btn-row">
        <button type="button" className="btn" onClick={() => onCancel()} data-silent>
          Cancel
        </button>
        <button type="button" className="btn is-primary" onClick={() => void send()} disabled={secs === null || busy} data-silent>
          Send
        </button>
      </div>
    </div>
  )
}
