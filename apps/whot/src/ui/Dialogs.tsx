// Small sheets: mode, difficulty, rename, confirm, reactions.
import { useState, type FormEvent, type ReactNode } from 'react'
import type { Level } from '../bot/search'
import { LEVELS, LEVEL_INFO } from '../lib/levels'
import type { Mode } from '../lib/settings'
import { DECK, SHAPES, type Shape } from '../../shared/game'
import type { Theme } from '@kit/lib/theme'
import { getCardFace, getShape } from '../render/cards'
import { NAME_MAX, REACTIONS, cleanName } from '../../shared/protocol'
import { ComputerIcon, OnlineIcon, PassIcon } from '@kit/ui/icons'
import { Sheet } from '@kit/ui/Sheet'

export const SHAPE_NAME: Record<Shape, string> = { circle: 'Circle', triangle: 'Triangle', cross: 'Cross', square: 'Square', star: 'Star' }

export const MODE_INFO: Record<Mode, { label: string; blurb: string; icon: ReactNode }> = {
  bot: { label: 'vs Computer', blurb: 'Play the bot. Works offline.', icon: <ComputerIcon /> },
  local: { label: 'Pass & play', blurb: 'Two to four players, one device.', icon: <PassIcon /> },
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

export function LevelOptions({ level, onPick, compact }: { level: Level; onPick: (l: Level) => void; compact?: boolean }) {
  return (
    <div className={compact ? 'segmented' : 'choice-list'} role="radiogroup" aria-label="Difficulty">
      {LEVELS.map((l) =>
        compact ? (
          <button key={l} type="button" role="radio" aria-checked={l === level} className={`seg tone-${l}${l === level ? ' is-on' : ''}`} onClick={() => onPick(l)}>
            <span aria-hidden>{LEVEL_INFO[l].emoji}</span> {LEVEL_INFO[l].label}
          </button>
        ) : (
          <button key={l} type="button" role="radio" aria-checked={l === level} className={`choice tone-${l}${l === level ? ' is-on' : ''}`} onClick={() => onPick(l)}>
            <span className="choice-icon is-emoji">{LEVEL_INFO[l].emoji}</span>
            <span className="choice-text">
              <span className="choice-label">{LEVEL_INFO[l].label}</span>
              <span className="choice-blurb">{LEVEL_INFO[l].blurb}</span>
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
  players: number
  onPick: (l: Level) => void
  onPlayers: (n: number) => void
  onClose: () => void
}

export function DifficultySheet({ level, players, onPick, onPlayers, onClose }: DifficultyProps) {
  return (
    <Sheet title="Computer players" onClose={onClose}>
      <PlayerCount value={players} onPick={onPlayers} bots />
      <LevelOptions level={level} onPick={onPick} />
    </Sheet>
  )
}

/** After playing a Whot: which shape do you want? */
export function ShapeSheet({ theme, held, onPick, onClose }: { theme: Theme; held: (s: Shape) => number; onPick: (s: Shape) => void; onClose: () => void }) {
  return (
    <Sheet title="What do you need?" onClose={onClose} compact>
      <div className="shape-grid">
        {SHAPES.map((s) => (
          <button key={s} type="button" className="shape-btn" onClick={() => onPick(s)} aria-label={`${SHAPE_NAME[s]}, you hold ${held(s)}`}>
            <img src={getShape(s, theme)} width={48} height={48} alt="" />
            <span className="shape-name">{SHAPE_NAME[s]}</span>
            <span className="shape-held">{held(s) ? `You have ${held(s)}` : 'None'}</span>
          </button>
        ))}
      </div>
    </Sheet>
  )
}

const RULES: [n: number, card: number, name: string, what: string][] = [
  [1, 0, 'Hold on', 'Play again.'],
  [2, 1, 'Pick two', 'Next player picks 2, or passes it on with another 2.'],
  [8, 6, 'Suspension', 'Next player misses a turn.'],
  [14, 11, 'General market', 'Everyone else picks 1. You play again.'],
  [20, DECK.length - 1, 'Whot', 'Goes on anything except a pick. You call the next shape.'],
]

export function Rules({ theme }: { theme: Theme }) {
  return (
    <>
      <p className="sheet-text">Match the top card by shape or number. Can't, or don't want to? Go to market. First to finish their cards wins.</p>
      <p className="sheet-text">
        <strong>You need a closer.</strong> You can't finish on 1, 2, 8, 14 or 20. If one of those is your last card, it still does its job, then you go to market.
      </p>
      <ul className="rules">
        {RULES.map(([n, card, name, what]) => (
          <li key={n}>
            <img src={getCardFace(card, theme)} alt="" width={40} height={60} />
            <span>
              <strong>
                {n} · {name}
              </strong>
              {what}
            </span>
          </li>
        ))}
      </ul>
      <p className="sheet-text">If the market finishes, everyone counts their cards and the lowest total wins. Stars count double.</p>
    </>
  )
}

export function RulesSheet({ theme, onClose }: { theme: Theme; onClose: () => void }) {
  return (
    <Sheet title="How to play" onClose={onClose}>
      <Rules theme={theme} />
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

export function ReactionsSheet({ onSend, onClose, cooling }: { onSend: (id: number) => void; onClose: () => void; cooling: boolean }) {
  const phrases = REACTIONS.map((r, i) => ({ r, i })).filter(({ r }) => /[a-z]/i.test(r))
  const emojis = REACTIONS.map((r, i) => ({ r, i })).filter(({ r }) => !/[a-z]/i.test(r))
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
