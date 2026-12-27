// The chat button's sheet: send a quick message, make the set your own, or report someone.
import { useState, type FormEvent } from 'react'
import type { Person } from '../net/useChat'
import { getProfile, updateProfile } from '../lib/profile'
import { EMOJI_SLOTS, PHRASE_MAX, PHRASE_SLOTS, REPORT_REASONS, cleanQuick, firstEmoji, quickOf, type Quick, type ReportReason } from '../shared/chat'
import { Sheet } from './Sheet'

interface Props {
  defaults: readonly string[] // this game's own phrases and emojis
  cooling: boolean
  people: Person[]
  onSend: (text: string) => void
  onReport: (p: Person, why: ReportReason) => void
  onClose: () => void
}

export function ChatSheet({ defaults, cooling, people, onSend, onReport, onClose }: Props) {
  const [page, setPage] = useState<'send' | 'edit' | 'report' | 'thanks'>('send')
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
  if (page === 'report') return <ReportPlayer people={people} onReport={(p, why) => (onReport(p, why), setPage('thanks'))} onClose={onClose} />
  if (page === 'thanks')
    return (
      <Sheet title="Report sent" onClose={onClose} compact>
        <p className="sheet-text">Thank you. We'll look at it. You won't see their messages for the rest of this game room.</p>
        <button type="button" className="btn is-primary is-wide" onClick={onClose}>
          Done
        </button>
      </Sheet>
    )
  return (
    <Sheet title="Send a reaction" onClose={onClose}>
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
      <div className="react-foot">
        <button type="button" onClick={() => setPage('edit')}>
          Change these
        </button>
        {people.length > 0 && (
          <button type="button" onClick={() => setPage('report')}>
            Report a player
          </button>
        )}
      </div>
    </Sheet>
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

function ReportPlayer({ people, onReport, onClose }: { people: Person[]; onReport: (p: Person, why: ReportReason) => void; onClose: () => void }) {
  const [who, setWho] = useState(0)
  const [why, setWhy] = useState<ReportReason>('words')
  const pick = <T,>(label: string, options: [T, string][], value: T, onPick: (v: T) => void) => (
    <div className="react-grid" role="radiogroup" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={String(v)} type="button" role="radio" aria-checked={v === value} className={`react-chip${v === value ? ' is-on' : ''}`} onClick={() => onPick(v)}>
          {text}
        </button>
      ))}
    </div>
  )
  return (
    <Sheet title={people.length === 1 ? `Report ${people[0].name}` : 'Report a player'} onClose={onClose}>
      {people.length > 1 && pick('Who', people.map((p, i): [number, string] => [i, p.name]), who, setWho)}
      {pick('Why', Object.entries(REPORT_REASONS) as [ReportReason, string][], why, setWhy)}
      <p className="field-note">We get their name and the last messages they sent here. They aren't told.</p>
      <button type="button" className="btn is-primary is-wide" onClick={() => onReport(people[who], why)}>
        Send report
      </button>
    </Sheet>
  )
}
