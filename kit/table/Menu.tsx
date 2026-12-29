// Main menu (from the gold button).
import { useEffect, useState, type ReactNode } from 'react'
import { track } from '../lib/analytics'
import { canVibrate } from '../lib/hooks'
import type { GameSettings, Level, Mode, ThemePref } from '../lib/settings'
import { updateProfile } from '../lib/profile'
import { canPromptInstall, isIOS, isStandalone, promptInstall } from '../lib/pwa'
import type { GameId } from '../shared/games'
import { NAME_MAX, cleanName } from '../shared/rooms'
import { LookRow } from '../ui/LookRow'
import { openFeedback } from '../ui/feedback'
import { PatchesIcon } from '../ui/icons'
import { Sheet } from '../ui/Sheet'
import { LEVELS, LevelOptions, ModeOptions, PlayerCount, type LevelInfo, type ModeWords } from './Dialogs'

let iosHintTracked = false // once per session, not per menu open

interface Props {
  title: string
  game: GameId
  settings: GameSettings
  /** Leave out for games of pure luck. */
  levels?: LevelInfo
  /** Seats at the table per mode. Leave out for games that are always two players. */
  players?: { bot: number; local: number }
  mode: Mode
  /** Just you: no computer to set, no wins to count. */
  solo?: boolean
  words?: ModeWords
  best?: number // alone
  canNewGame: boolean
  matched: boolean // in a matched game your name is hidden behind a random one
  /** Online with friends: pause, or end a game that stands still. */
  hold?: { label: string; off?: boolean; run: () => void } | null
  onHome: () => void
  onNewGame: () => void
  onMode: (m: Mode) => void
  onLevel: (l: Level) => void
  onPlayers: (n: number) => void
  /** How to play. */
  rules: ReactNode
  onRename: (name: string) => void
  onClose: () => void
}

export function Menu({ title, game, levels, players, rules, settings, mode, solo, words = {}, best, canNewGame, matched, hold, onHome, onNewGame, onMode, onLevel, onPlayers, onRename, onClose }: Props) {
  const [name, setName] = useState(settings.name)
  const [installable, setInstallable] = useState(canPromptInstall)
  const commitName = () => {
    const n = cleanName(name)
    if (n && n !== settings.name) onRename(n)
    else setName(settings.name)
  }
  const { stats } = settings
  const showIosHint = !installable && isIOS() && !isStandalone()
  useEffect(() => {
    if (!showIosHint || iosHintTracked) return
    iosHintTracked = true
    track('ios_hint_shown')
  }, [showIosHint])
  const setSound = (sound: boolean) => {
    updateProfile({ sound })
    track('setting', { key: 'sound', value: sound ? 'on' : 'off' })
  }
  const setHaptics = (haptics: boolean) => {
    updateProfile({ haptics })
    track('setting', { key: 'haptics', value: haptics ? 'on' : 'off' })
  }
  const setTheme = (pref: ThemePref) => {
    if (pref === settings.theme) return
    updateProfile({ theme: pref })
    track('setting', { key: 'theme', value: pref })
  }

  return (
    <Sheet title={title} onClose={onClose}>
      <div className="btn-row">
        <button type="button" className="btn" onClick={onHome}>
          <PatchesIcon /> All games
        </button>
        {hold && (
          <button type="button" className="btn" onClick={hold.run} disabled={hold.off}>
            {hold.label}
          </button>
        )}
        {canNewGame && (
          <button type="button" className="btn is-primary" onClick={onNewGame}>
            New game
          </button>
        )}
      </div>

      {Object.keys(words.modes ?? {}).length !== 1 && (
        <Section title="Mode">
          <ModeOptions mode={mode} words={words} onPick={onMode} />
        </Section>
      )}

      {mode === 'bot' && !solo && (
        <Section title="Computer">
          {levels && players?.bot !== 1 && <LevelOptions level={settings.level} info={levels} onPick={onLevel} compact />}
          {players && <PlayerCount value={players.bot} onPick={onPlayers} bots alone={words.alone} />}
        </Section>
      )}
      {mode === 'local' && players && (
        <Section title="Players">
          <PlayerCount value={players.local} onPick={onPlayers} />
        </Section>
      )}

      <Section title="Your name">
        <input
          className="text-input"
          value={name}
          maxLength={NAME_MAX}
          onChange={(e) => setName(e.target.value)}
          onBlur={commitName}
          onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          enterKeyHint="done"
          aria-label="Your name"
        />
        {matched && <p className="field-note">This match uses random names, so your opponent won't see this one.</p>}
      </Section>

      <Section title="Settings">
        <div className="rows">
          <Toggle label="Sound" on={settings.sound} onChange={setSound} />
          {canVibrate() && <Toggle label="Haptics" on={settings.haptics} onChange={setHaptics} />}
          <div className="row">
            <span className="row-label">Theme</span>
            <div className="segmented is-small" role="radiogroup" aria-label="Theme">
              {(['light', 'dark', 'system'] as ThemePref[]).map((t) => (
                <button key={t} type="button" role="radio" aria-checked={settings.theme === t} className={`seg${settings.theme === t ? ' is-on' : ''}`} onClick={() => setTheme(t)}>
                  {t[0].toUpperCase() + t.slice(1)}
                </button>
              ))}
            </div>
          </div>
          <LookRow />
        </div>
      </Section>

      {!solo && <Section title="Stats">
        <table className="stats">
          <thead>
            <tr>
              <th />
              <th>Won</th>
              <th>Lost</th>
              <th>Drawn</th>
            </tr>
          </thead>
          <tbody>
            {(levels ? LEVELS : words.friendsOnly ? [] : (['medium'] as const)).map((l) => (
              <tr key={l}>
                <th>
                  <span aria-hidden>{levels?.[l].emoji ?? '🎲'}</span> {levels?.[l].label ?? 'Computer'}
                </th>
                <td>{stats.bot[l].wins}</td>
                <td>{stats.bot[l].losses}</td>
                <td>{stats.bot[l].draws}</td>
              </tr>
            ))}
            <tr>
              <th>
                <span aria-hidden>🧵</span> Online
              </th>
              <td>{stats.online.wins}</td>
              <td>{stats.online.losses}</td>
              <td>{stats.online.draws}</td>
            </tr>
          </tbody>
        </table>
        {best ? <p className="streak">Best alone <strong>{best}</strong> tries</p> : null}
        <p className="streak">
          Streak <strong>{stats.streak}</strong>
          <span className="dot" aria-hidden>
            ·
          </span>
          Best <strong>{stats.best}</strong>
        </p>
      </Section>}

      {!isStandalone() && (installable || showIosHint) && (
        <Section title="Install">
          {installable ? (
            <button
              type="button"
              className="btn is-wide"
              onClick={async () => {
                await promptInstall()
                setInstallable(canPromptInstall())
              }}
            >
              Add these games to your home screen
            </button>
          ) : (
            <p className="sheet-text">
              Tap <strong>Share</strong> then <strong>Add to Home Screen</strong> to keep these games on your phone. They work offline.
            </p>
          )}
        </Section>
      )}

      <Section title="How to play">
        {rules}
      </Section>

      <button type="button" className="btn is-wide" onClick={() => openFeedback(game)}>
        Send feedback or ask for a game
      </button>
    </Sheet>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="menu-section">
      <h3 className="section-title">{title}</h3>
      {children}
    </section>
  )
}

function Toggle({ label, on, onChange }: { label: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="row">
      <span className="row-label">{label}</span>
      <button type="button" role="switch" aria-checked={on} aria-label={label} className={`switch${on ? ' is-on' : ''}`} onClick={() => onChange(!on)}>
        <span className="switch-knob" />
      </button>
    </div>
  )
}
