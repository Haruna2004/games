// The card that shows when a game with friends stands still, and the request for a break. The same in every game.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { AWAY_MS, WAIT_MS, type HoldSay, type HoldState } from '../shared/hold'
import './hold.css'

interface Props {
  room: (HoldState & { status: string; anonymous: boolean }) | null
  you: number
  inGame: number // how many are playing
  clockSkew: number
  nameOf: (seat: number) => string
  say: (what: HoldSay) => void
  toast: (msg: string) => void
  noPause?: boolean
  watching?: boolean // sees it, has no say in it
  onLeave: () => void
}

export interface HoldUI {
  /** Nobody can move. */
  stopped: boolean
  paused: boolean
  status: string | null
  card: ReactNode
  /** The button in the menu, if there's anything to offer. */
  button: { label: string; off?: boolean; run: () => void } | null
}

export function useHold({ room, you, inGame, clockSkew, nameOf, say, toast, noPause, watching, onLeave }: Props): HoldUI {
  const playing = room?.status === 'playing' && !room.anonymous
  const hold = playing ? room.hold : null
  const ask = playing ? room.ask : null
  const [now, setNow] = useState(Date.now)
  const [quietTill, setQuiet] = useState(0) // "Keep waiting", or "Not now"
  const id = hold ? `${hold.why}${hold.seat}:${hold.at}` : ask ? `ask${ask.at}` : ''
  useEffect(() => {
    setQuiet(0)
    if (!id) return
    setNow(Date.now())
    const t = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(t)
  }, [id])

  // your own request: say when it's asked, and when nobody took it up
  const mine = ask?.from === you
  const asked = useRef(false)
  useEffect(() => {
    if (mine && !asked.current) toast('Asked for a pause')
    else if (!mine && asked.current && playing && !hold) toast('No pause right now')
    asked.current = mine
  }, [mine])

  const none: HoldUI = { stopped: false, paused: false, status: null, card: null, button: null }
  if (!playing) return none
  if (watching) return { ...none, stopped: !!hold, paused: hold?.why === 'pause', status: hold && (hold.why === 'pause' ? 'Paused' : hold.why === 'slow' ? `${nameOf(hold.seat)} ran out of time` : `Waiting for ${nameOf(hold.seat)}…`) }
  const card = (title: string, text: string, buttons: ReactNode, more?: ReactNode) => (
    <div className="hold" role="alertdialog" aria-label={title}>
      <div className="hold-card linen-panel">
        <h2>{title}</h2>
        {text && <p>{text}</p>}
        <div className="btn-row">{buttons}</div>
        {more}
      </div>
    </div>
  )
  const button = (label: string, run: () => void, primary = false) => (
    <button type="button" className={`btn${primary ? ' is-primary' : ''}`} onClick={run}>
      {label}
    </button>
  )

  if (!hold) {
    const open = !!ask && !mine && !ask.no.includes(you)
    return {
      ...none,
      button: noPause ? null : ask && !mine ? { label: 'Pause', run: () => say('yes') } : { label: mine ? 'Asked…' : 'Pause', off: mine, run: () => say('ask') },
      card: open ? card(`${nameOf(ask.from)} wants a pause`, 'The game will wait for you both.'.replace('you both', inGame > 2 ? 'everyone' : 'you both'), <>{button('Not now', () => say('no'))}{button('Pause', () => say('yes'), true)}</>) : null,
    }
  }

  if (hold.why === 'pause') {
    const count = hold.goAt ? Math.max(1, Math.ceil((hold.goAt - clockSkew - now) / 1000)) : 0
    return {
      stopped: true,
      paused: true,
      status: 'Paused',
      button: null,
      card: count
        ? card(String(Math.min(3, count)), 'Get ready', null)
        : card('Paused', 'You can close this and come back. The game will wait.', button('Resume', () => say('resume'), true), <button type="button" className="link-btn" onClick={onLeave}>All games</button>),
    }
  }

  const late = hold.why === 'slow'
  if (hold.seat === you) return { ...none, status: late ? 'Out of time, play now' : null }
  const name = nameOf(hold.seat)
  const ready = late || now + clockSkew >= hold.at + AWAY_MS
  const wait = () => (late ? say('wait') : setQuiet(Date.now() + WAIT_MS))
  return {
    stopped: true,
    paused: false,
    status: late ? `${name} ran out of time` : `Waiting for ${name}…`,
    button: ready ? { label: 'End game', run: () => say('end') } : null,
    card:
      ready && now >= quietTill
        ? card(
            late ? `${name} ran out of time` : `${name} is away`,
            late ? 'Give them more time, or stop here. Nobody loses.' : 'The game is on hold. If you end it, nobody loses.',
            <>{button('End game', () => say('end'))}{button('Keep waiting', wait, true)}</>,
            inGame > 2 && (
              <button type="button" className="link-btn" onClick={() => say('skip')}>
                Play on without {name}
              </button>
            ),
          )
        : null,
  }
}
