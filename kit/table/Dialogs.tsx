// Small sheets every table game uses: mode, computer players, rename, confirm, reactions.
import { useState, type FormEvent, type ReactNode } from 'react'
import type { Level, Mode } from '../lib/settings'
import { NAME_MAX, cleanName } from '../shared/rooms'
import { ComputerIcon, OnlineIcon, PassIcon } from '../ui/icons'
import { Sheet } from '../ui/Sheet'

export const LEVELS: Level[] = ['easy', 'medium', 'hard']
export type LevelInfo = Record<Level, { label: string; emoji: string; blurb: string }>
/** Every game has the same three levels; only the words differ. */
export const levelInfo = (easy: string, medium: string, hard: string): LevelInfo => ({
  easy: { label: 'Easy', emoji: '🌱', blurb: easy },
  medium: { label: 'Medium', emoji: '🌿', blurb: medium },
  hard: { label: 'Hard', emoji: '🌳', blurb: hard },
})

const MODE_INFO: Record<Mode, { label: string; blurb: string; icon: ReactNode }> = {
  bot: { label: 'vs Computer', blurb: 'Play the bot. Works offline.', icon: <ComputerIcon /> },
  local: { label: 'Pass & play', blurb: 'One device, taking turns.', icon: <PassIcon /> },
  online: { label: 'Online', blurb: 'Find a player, or invite friends.', icon: <OnlineIcon /> },
}

export function ModeOptions({ mode, onPick }: { mode: Mode; onPick: (m: Mode) => void }) {
  return (
    <div className="choice-list" role="list">
      {(Object.keys(MODE_INFO) as Mode[]).map((m) => (
        <button key={m} type="button" role="listitem" className={`choice${m === mode ? ' is-on' : ''}`} onClick={() => onPick(m)} aria-current={m === mode}>
          <span className="choice-icon">{MODE_INFO[m].icon}</span>
          <span className="choice-text">
            <span className="choice-label">{MODE_INFO[m].label}</span>
            <span className="choice-blurb">{MODE_INFO[m].blurb}</span>
          </span>
          {m === mode && <span className="choice-check" aria-hidden />}
        </button>
      ))}
    </div>
  )
}

export function ModeSheet({ mode, onPick, onClose }: { mode: Mode; onPick: (m: Mode) => void; onClose: () => void }) {
  return (
    <Sheet title="Choose a mode" onClose={onClose}>
      <ModeOptions mode={mode} onPick={onPick} />
    </Sheet>
  )
}

export function LevelOptions({ level, info, onPick, compact }: { level: Level; info: LevelInfo; onPick: (l: Level) => void; compact?: boolean }) {
  return (
    <div className={compact ? 'segmented' : 'choice-list'} role="radiogroup" aria-label="Difficulty">
      {LEVELS.map((l) =>
        compact ? (
          <button key={l} type="button" role="radio" aria-checked={l === level} className={`seg tone-${l}${l === level ? ' is-on' : ''}`} onClick={() => onPick(l)}>
            <span aria-hidden>{info[l].emoji}</span> {info[l].label}
          </button>
        ) : (
          <button key={l} type="button" role="radio" aria-checked={l === level} className={`choice tone-${l}${l === level ? ' is-on' : ''}`} onClick={() => onPick(l)}>
            <span className="choice-icon is-emoji">{info[l].emoji}</span>
            <span className="choice-text">
              <span className="choice-label">{info[l].label}</span>
              <span className="choice-blurb">{info[l].blurb}</span>
            </span>
            {l === level && <span className="choice-check" aria-hidden />}
          </button>
        ),
      )}
    </div>
  )
}

/** How many sit at the table. */
export function PlayerCount({ value, onPick, bots }: { value: number; onPick: (n: number) => void; bots?: boolean }) {
  return (
    <div className="segmented" role="radiogroup" aria-label={bots ? 'Computer opponents' : 'Players'}>
      {[2, 3, 4].map((n) => (
        <button key={n} type="button" role="radio" aria-checked={n === value} className={`seg${n === value ? ' is-on' : ''}`} onClick={() => onPick(n)}>
          {bots ? `${n - 1} computer${n > 2 ? 's' : ''}` : `${n} players`}
        </button>
      ))}
    </div>
  )
}

interface DifficultyProps {
  level: Level
  /** Leave out for games of pure luck. */
  info?: LevelInfo
  /** Leave out for games that are always two players. */
  players?: number
  onPick: (l: Level) => void
  onPlayers: (n: number) => void
  onClose: () => void
}

export function DifficultySheet({ level, info, players, onPick, onPlayers, onClose }: DifficultyProps) {
  return (
    <Sheet title="Computer players" onClose={onClose}>
      {players !== undefined && <PlayerCount value={players} onPick={onPlayers} bots />}
      {info && <LevelOptions level={level} info={info} onPick={onPick} />}
    </Sheet>
  )
}

export function RenameSheet({ title, value, onSave, onClose }: { title: string; value: string; onSave: (v: string) => void; onClose: () => void }) {
  const [v, setV] = useState(value)
  const submit = (e: FormEvent) => {
    e.preventDefault()
    const name = cleanName(v)
    if (name) onSave(name)
    else onClose()
  }
  return (
    <Sheet title={title} onClose={onClose} compact>
      <form className="rename" onSubmit={submit}>
        <input
          className="text-input"
          value={v}
          maxLength={NAME_MAX}
          onChange={(e) => setV(e.target.value)}
          onFocus={(e) => e.target.select()}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          enterKeyHint="done"
          aria-label="Name"
          data-autofocus
        />
        <div className="btn-row">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn is-primary" disabled={!cleanName(v)}>
            Save
          </button>
        </div>
      </form>
    </Sheet>
  )
}

export interface ConfirmInfo {
  title: string
  body: string
  ok: string
  onOk: () => void
  danger?: boolean
}

export function ConfirmSheet({ info, onClose }: { info: ConfirmInfo; onClose: () => void }) {
  return (
    <Sheet title={info.title} onClose={onClose} compact>
      <p className="sheet-text">{info.body}</p>
      <div className="btn-row">
        <button type="button" className="btn" onClick={onClose} data-autofocus>
          Keep playing
        </button>
        <button type="button" className={`btn is-primary${info.danger ? ' is-danger' : ''}`} onClick={info.onOk}>
          {info.ok}
        </button>
      </div>
    </Sheet>
  )
}

export function ReactionsSheet({ reactions, onSend, onClose, cooling }: { reactions: readonly string[]; onSend: (id: number) => void; onClose: () => void; cooling: boolean }) {
  const phrases = reactions.map((r, i) => ({ r, i })).filter(({ r }) => /[a-z]/i.test(r))
  const emojis = reactions.map((r, i) => ({ r, i })).filter(({ r }) => !/[a-z]/i.test(r))
  return (
    <Sheet title="Send a reaction" onClose={onClose}>
      <div className="react-grid">
        {phrases.map(({ r, i }) => (
          <button key={i} type="button" className="react-chip" disabled={cooling} onClick={() => onSend(i)}>
            {r}
          </button>
        ))}
      </div>
      <div className="react-emojis">
        {emojis.map(({ r, i }) => (
          <button key={i} type="button" className="react-emoji" disabled={cooling} onClick={() => onSend(i)} aria-label={`Send ${r}`}>
            {r}
          </button>
        ))}
      </div>
    </Sheet>
  )
}
