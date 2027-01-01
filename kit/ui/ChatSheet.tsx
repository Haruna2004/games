// The chat button's sheet: quick messages, voice notes, making the set your own, and muting or reporting someone.
import { useState, type FormEvent } from 'react'
import type { Person } from '../net/useChat'
import { getProfile, updateProfile } from '../lib/profile'
import { EMOJI_SLOTS, PHRASE_MAX, PHRASE_SLOTS, REPORT_REASONS, TEXT_MAX, cleanPhrase, cleanQuick, firstEmoji, quickOf, type Quick, type ReportReason } from '../shared/chat'
import { canRecord } from '../lib/voice'
import { MicIcon, SendIcon } from './icons'
import { Sheet } from './Sheet'
import { VoiceRecorder } from './VoiceRecorder'

interface Props {
  defaults: readonly string[] // this game's own phrases and emojis
  cooling: boolean
  people: Person[]
  onSend: (text: string) => void
  onVoice?: (clip: Uint8Array<ArrayBuffer>) => void // left out while watching
  isMuted: (p: Person) => boolean
  onMute: (p: Person, on: boolean) => void
  onReport: (p: Person, why: ReportReason) => void
  onClose: () => void
}

export function ChatSheet({ defaults, cooling, people, onSend, onVoice, isMuted, onMute, onReport, onClose }: Props) {
  const [page, setPage] = useState<'send' | 'voice' | 'edit' | 'people' | 'thanks'>('send')
  const [reporting, setReporting] = useState<Person | null>(null)
  const [problem, setProblem] = useState('')
  const [quick, setQuick] = useState<Quick>(() => getProfile().quick ?? quickOf(defaults))

  if (page === 'edit')
    return (
      <EditQuick
        quick={quick}
        onSave={(q) => {
          const own = q && cleanQuick(q)
          const empty = !own?.phrases.length && !own?.emojis.length
          updateProfile({ quick: empty ? null : own })
          setQuick(empty ? quickOf(defaults) : own!)
          setPage('send')
        }}
        onClose={onClose}
      />
    )
  if (page === 'voice' && onVoice)
    return (
      <Sheet title="Voice note" onClose={onClose} compact>
        <VoiceRecorder onSend={onVoice} onCancel={(why = '') => (setProblem(why), setPage('send'))} />
      </Sheet>
    )
  if (reporting && page === 'people') return <ReportPlayer who={reporting} onReport={(why) => (onReport(reporting, why), setPage('thanks'))} onClose={onClose} />
  if (page === 'people')
    return (
      <Sheet title="Mute or report" onClose={onClose}>
        <div>
          {people.map((p) => (
            <div key={`${p.seat}:${p.name}`} className="people-row">
              <strong>{p.name}</strong>
              <button type="button" className="btn" onClick={() => onMute(p, !isMuted(p))} aria-label={`${isMuted(p) ? 'Unmute' : 'Mute'} ${p.name}`}>
                {isMuted(p) ? 'Unmute' : 'Mute'}
              </button>
              <button type="button" className="btn" onClick={() => setReporting(p)} aria-label={`Report ${p.name}`}>
                Report
              </button>
            </div>
          ))}
        </div>
        <p className="field-note">Muting hides their messages and voice notes from you. They aren't told.</p>
      </Sheet>
    )
  if (page === 'thanks')
    return (
      <Sheet title="Report sent" onClose={onClose} compact>
        <p className="sheet-text">Thank you. We'll look at it. They're muted for you too.</p>
        <button type="button" className="btn is-primary is-wide" onClick={onClose}>
          Done
        </button>
      </Sheet>
    )
  return (
    <Sheet title="Say something" onClose={onClose}>
      <TypeMessage cooling={cooling} onSend={onSend} />
      <div className="react-grid">
        {quick.phrases.map((t) => (
          <button key={t} type="button" className="react-chip" disabled={cooling} onClick={() => onSend(t)}>
            {t}
          </button>
        ))}
      </div>
      <div className="react-emojis">
        {quick.emojis.map((t) => (
          <button key={t} type="button" className="react-emoji" disabled={cooling} onClick={() => onSend(t)} aria-label={`Send ${t}`}>
            {t}
          </button>
        ))}
      </div>
      {onVoice && canRecord() && (
        <button type="button" className="btn voice-start" disabled={cooling} onClick={() => setPage('voice')} data-silent>
          <MicIcon /> Record a voice note
        </button>
      )}
      {problem && (
        <p className="field-note" role="alert">
          {problem}
        </p>
      )}
      <div className="react-foot">
        <button type="button" onClick={() => setPage('edit')}>
          Change these
        </button>
        {people.length > 0 && (
          <button type="button" onClick={() => setPage('people')}>
            Mute or report
          </button>
        )}
      </div>
    </Sheet>
  )
}

/** Your own words. They pop up over the table and go away: nothing is kept. */
function TypeMessage({ cooling, onSend }: { cooling: boolean; onSend: (text: string) => void }) {
  const [text, setText] = useState('')
  const clean = cleanPhrase(text, TEXT_MAX)
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (clean && !cooling) onSend(clean)
  }
  return (
    <form className="type-message" onSubmit={submit}>
      {/* with a real keyboard you can type at once; on a phone the keyboard waits for a tap */}
      <input className="text-input" value={text} maxLength={TEXT_MAX} onChange={(e) => setText(e.target.value)} placeholder="Type a message" autoComplete="off" enterKeyHint="send" aria-label="Message" data-autofocus={matchMedia('(pointer: fine)').matches || undefined} />
      <button type="submit" className="btn is-primary" disabled={!clean || cooling} aria-label="Send" data-silent>
        <SendIcon />
      </button>
    </form>
  )
}

const fill = (list: string[], n: number) => Array.from({ length: n }, (_, i) => list[i] ?? '')

function EditQuick({ quick, onSave, onClose }: { quick: Quick; onSave: (q: Quick | null) => void; onClose: () => void }) {
  const [phrases, setPhrases] = useState(() => fill(quick.phrases, PHRASE_SLOTS))
  const [emojis, setEmojis] = useState(() => fill(quick.emojis, EMOJI_SLOTS))
  const put = (list: string[], i: number, v: string) => list.map((old, j) => (j === i ? v : old))
  const submit = (e: FormEvent) => {
    e.preventDefault()
    onSave({ phrases, emojis })
  }
  return (
    <Sheet title="Your phrases and emojis" onClose={onClose}>
      <form className="quick-edit" onSubmit={submit}>
        <div className="quick-phrases">
          {phrases.map((v, i) => (
            <input key={i} className="text-input" value={v} maxLength={PHRASE_MAX} onChange={(e) => setPhrases(put(phrases, i, e.target.value))} placeholder="Add one" autoComplete="off" enterKeyHint="done" aria-label={`Phrase ${i + 1}`} />
          ))}
        </div>
        <div className="quick-emojis">
          {emojis.map((v, i) => (
            <input
              key={i}
              className="text-input"
              value={v}
              // typing a new one replaces the old one
              onChange={(e) => setEmojis(put(emojis, i, firstEmoji(e.target.value.replace(v, '')) || (e.target.value.includes(v) ? v : '')))}
              onFocus={(e) => e.target.select()}
              placeholder="+"
              autoComplete="off"
              enterKeyHint="done"
              aria-label={`Emoji ${i + 1}`}
            />
          ))}
        </div>
        <p className="field-note">Used in every game. Clear one to remove it.</p>
        <div className="btn-row">
          <button type="button" className="btn" onClick={() => onSave(null)}>
            Use the originals
          </button>
          <button type="submit" className="btn is-primary">
            Save
          </button>
        </div>
      </form>
    </Sheet>
  )
}

function ReportPlayer({ who, onReport, onClose }: { who: Person; onReport: (why: ReportReason) => void; onClose: () => void }) {
  const [why, setWhy] = useState<ReportReason>('words')
  return (
    <Sheet title={`Report ${who.name}`} onClose={onClose}>
      <div className="react-grid" role="radiogroup" aria-label="Why">
        {(Object.entries(REPORT_REASONS) as [ReportReason, string][]).map(([v, text]) => (
          <button key={v} type="button" role="radio" aria-checked={v === why} className={`react-chip${v === why ? ' is-on' : ''}`} onClick={() => setWhy(v)}>
            {text}
          </button>
        ))}
      </div>
      <p className="field-note">We get their name and the last messages they sent here, but not the sound of voice notes. They aren't told.</p>
      <button type="button" className="btn is-primary is-wide" onClick={() => onReport(why)}>
        Send report
      </button>
    </Sheet>
  )
}
