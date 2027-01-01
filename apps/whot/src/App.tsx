// Whot: one table screen + sheets. Wires vs Computer, Pass & play and Online.
// Every mode ends up as a View (what one seat may know), so the table never cares which it is.
import { useHold } from '@kit/ui/useHold'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { DECK, MAX_SEATS, apply, fits, isLegal, newGame, nextSeat, viewFor, type Action, type GameState, type Seat, type Shape, type View } from '../shared/game'
import { REACTIONS, TURN_MS, normalizeCode, randomCode } from '../shared/protocol'
import { haptic, playSound, unlockAudio } from '@kit/lib/sound'
import { askBot, type Level } from './bot/client'
import { track } from '@kit/lib/analytics'
import { useNetworkOnline } from '@kit/lib/hooks'
import { recordResult, updateSettings, useSettings, getSettings, type Mode } from './lib/settings'
import { useTheme } from '@kit/lib/theme'
import { useMatchmaking } from '@kit/net/lobby'
import { useGroup } from '@kit/net/useGroup'
import { readRoomFromUrl, roomLink, useOnlineRoom } from './net/online'
import { Rules, RulesSheet, SHAPE_NAME, ShapeSheet } from './ui/Dialogs'
import { ConfirmSheet, DifficultySheet, ModeSheet, RenameSheet, type ConfirmInfo } from '@kit/table/Dialogs'
import { LEVEL_INFO } from './lib/levels'
import { ChevronIcon, HelpIcon, MenuIcon, ShareIcon, UpdateIcon } from '@kit/ui/icons'
import { getPieceSprite } from '@kit/render/buttons'
import { Menu } from '@kit/table/Menu'
import { MiniFan } from './ui/MiniFan'
import { useChat } from '@kit/net/useChat'
import { ChatButton, RoomTag } from '@kit/ui/ChatButton'
import { OWN_MS, readMs } from '@kit/shared/chat'
import { ChatSheet } from '@kit/ui/ChatSheet'
import { isWatcher, useWatch } from '@kit/ui/useWatch'
import { NameLabel, ReactionBubble } from '@kit/table/NameLabel'
import { MatchSearch, MatchedWaiting } from '@kit/ui/MatchSearch'
import { GroupPanel } from '@kit/ui/GroupPanel'
import { Offline, OnlineSheet, RoomCode, type Pieces } from '@kit/ui/OnlineSheet'
import { Table } from './ui/Table'
import { TurnStatus } from '@kit/table/TurnStatus'
import { applyUpdate, freshGame, justUpdated, setGameInProgress, useUpdateStatus } from '@kit/lib/pwa'
import '@kit/table/shell.css'
import './App.css'

// ?room=CODE joins online straight away; the URL is cleaned so it isn't shared by accident.
// The room is kept per tab so a reload rejoins the same game.
const ROOM_KEY = 'whot:room'
const linkRoom = (() => {
  const raw = readRoomFromUrl()
  return raw !== null && !!normalizeCode(raw)
})()
const badRoomLink = (() => {
  const raw = readRoomFromUrl()
  return raw !== null && !normalizeCode(raw)
})()
const initialRoom = (() => {
  const raw = readRoomFromUrl()
  if (raw !== null) history.replaceState(null, '', location.pathname + location.hash)
  try {
    return normalizeCode(raw ?? sessionStorage.getItem(ROOM_KEY) ?? '')
  } catch {
    return raw === null ? null : normalizeCode(raw)
  }
})()
// set when the room came from Find a player (the server also says so via room.anonymous)
const MATCH_KEY = 'whot:matched'
const initialMatched = (() => {
  try {
    return !linkRoom && !!initialRoom && sessionStorage.getItem(MATCH_KEY) === '1'
  } catch {
    return false
  }
})()
function rememberRoom(code: string | null, matched: boolean) {
  try {
    if (code) sessionStorage.setItem(ROOM_KEY, code)
    else sessionStorage.removeItem(ROOM_KEY)
    if (code && matched) sessionStorage.setItem(MATCH_KEY, '1')
    else sessionStorage.removeItem(MATCH_KEY)
  } catch {
    // storage blocked: reload just won't rejoin
  }
}

// Dev only: ?mode=local, ?botDelay=100, ?matchWait=3 (offer the computer after 3s of looking)
const devParams = import.meta.env.DEV ? new URLSearchParams(location.search) : null
const devMode = devParams?.get('mode') as Mode | null
const devBotDelay = Number(devParams?.get('botDelay')) || undefined
const MATCH_WAIT_S = Number(devParams?.get('matchWait')) || 30

// The app always opens vs Computer unless a room link was used.
updateSettings({ mode: initialRoom ? 'online' : devMode === 'local' ? 'local' : 'bot' })

const deal = (players: number, starter: Seat) => newGame(Array.from({ length: MAX_SEATS }, (_, i) => i < players), starter)

const pieces: Pieces = (theme, size, dpr) => [0, 1].map((p) => getPieceSprite(p, theme, size, dpr))

type SheetState =
  | { id: 'menu' | 'mode' | 'online' | 'difficulty' | 'reactions' | 'rules' }
  | { id: 'rename'; who: 'me' | Seat }
  | { id: 'shape'; card: number }
  | { id: 'confirm'; info: ConfirmInfo }

const BOTS = ['', 'Ada', 'Bayo', 'Chidi']
const WIN_BUZZ = [24, 50, 24, 50, 70]
const NO_CARDS: number[] = []

function playOutcome(winner: Seat | null, me: Seat | null) {
  if (winner === null) playSound('draw')
  else if (me === null || winner === me) {
    playSound('win')
    haptic(WIN_BUZZ)
  } else {
    playSound('lose')
    haptic(40)
  }
}

/** What a player calls out as the last action lands. */
function callouts(v: View): [Seat, string][] {
  const out: [Seat, string][] = []
  for (const e of v.events) {
    if (e.k === 'play') {
      const n = DECK[e.card].n
      const special =
        e.shape ? `I need ${SHAPE_NAME[e.shape].toLowerCase()}!`
        : v.pick ? `Pick ${v.pick}!`
        : n === 1 ? 'Hold on!'
        : n === 8 ? 'Suspension!'
        : n === 14 ? 'General market!'
        : ''
      const text = v.result ? 'Check up!' : v.counts[e.seat] === 1 ? 'Last card!' : special
      if (text) out.push([e.seat, text])
    } else if (e.k === 'draw' && e.why === 'penalty') out.push([e.seat, `Picked ${e.n}`])
    else if (e.k === 'draw' && e.why === 'closer') out.push([e.seat, 'Needs a closer!'])
    else if (e.k === 'draw' && e.why === 'timeout') out.push([e.seat, 'Too slow!'])
  }
  return out
}

type SortBy = 'none' | 'shape' | 'number'
const NEXT_SORT: Record<SortBy, SortBy> = { none: 'shape', shape: 'number', number: 'shape' }
function sorted(hand: number[], by: SortBy) {
  if (by === 'none') return hand
  return hand.slice().sort((a, b) => (by === 'number' ? DECK[a].n - DECK[b].n || a - b : a - b))
}

export default function App() {
  const settings = useSettings()
  const theme = useTheme(settings.theme)
  const reduce = useReducedMotion() ?? false
  const netOnline = useNetworkOnline()
  const level = settings.level

  const [code, setCode] = useState<string | null>(initialRoom)
  const [matched, setMatched] = useState(initialMatched)
  const mode: Mode = settings.mode === 'online' && !code ? 'bot' : settings.mode
  const isOnline = mode === 'online'
  useEffect(() => rememberRoom(isOnline ? code : null, matched), [isOnline, code, matched])

  // --- local game (vs Computer / Pass & play)
  const [game, setGame] = useState<GameState>(() => deal(mode === 'local' ? settings.players.local : settings.players.bot, 0))
  const [round, setRound] = useState(0)
  const [names, setNames] = useState(['Player 1', 'Player 2', 'Player 3', 'Player 4'])
  // pass & play: whose cards are showing. Anyone else gets a "pass the phone" cover first.
  const [shownTo, setShownTo] = useState<string | null>(null)

  // --- online game
  const online = useOnlineRoom(isOnline ? code : null, settings.name, settings.clientId)
  const room = online.room
  const watching = isOnline && !!room && online.you === null
  // watching: the table is seen from the first seat that's taken
  const you: Seat = watching ? Math.max(0, room!.seats.findIndex(Boolean)) : isOnline ? (online.you ?? 0) : 0
  const isMatched = isOnline && (room ? room.anonymous : matched) // anonymous, server-assigned names, no renames
  // names outlive their seats, so "Ada wins" still reads right after Ada leaves
  const seatNames = useRef<string[]>([])
  room?.seats.forEach((s, i) => s && (seatNames.current[i] = s.name))

  // friends stay together from game to game
  const friends = isOnline && !!room && !room.anonymous
  const group = useGroup(friends ? code : null, 'whot')

  // optimistic: your card lands at once; the next server state replaces it
  const [sent, setPending] = useState<{ a: Action; on: View | null } | null>(null)
  // gone the moment a new state is here, never a render later: a card shown twice leaves its copy on the table for good
  const pending = sent && sent.on === online.view ? sent.a : null
  useEffect(() => setPending(null), [online.link])
  // no answer at all: give the turn back rather than leave the table locked
  useEffect(() => {
    if (!pending) return
    const id = setTimeout(() => setPending(null), 4000)
    return () => clearTimeout(id)
  }, [pending])
  const view: View | null = useMemo(() => {
    if (!isOnline) return viewFor(game, mode === 'local' ? game.turn : 0)
    const v = online.view
    if (!v || pending?.t !== 'play') return v
    return {
      ...v,
      hand: v.hand.filter((c) => c !== pending.card),
      pile: [...v.pile, pending.card],
      called: pending.shape ?? null,
      pick: 0,
      turn: -1,
      events: [{ k: 'play', seat: v.seat!, card: pending.card }],
    }
  }, [isOnline, mode, game, online.view, pending])

  const result = view?.result ?? null
  const over = !!result
  const me: Seat | null = mode === 'local' || watching ? null : you
  const gameKey = isOnline ? `o:${code}:${room?.round ?? 0}` : `l:${round}`
  const inGame = !watching && !!view && view.active[isOnline ? you : 0]
  const nameOf = (s: Seat) =>
    mode === 'local' ? names[s] : s === me ? 'You' : mode === 'bot' ? BOTS[s] : (seatNames.current[s] ?? 'Someone')

  // seats can change hands while the result is still up, so it goes by who sat there during the round
  const sat = useRef<{ round: number; me: Seat | null; names: string[] } | null>(null)
  if (isOnline && room?.status === 'playing') sat.current = { round: room.round, me, names: room.seats.map((s, i) => s?.name ?? sat.current?.names[i] ?? '') }
  const then = isOnline && over && sat.current?.round === room?.round ? sat.current : null
  const wasMe = then ? then.me : me
  const wasName = (s: Seat) => (then ? (s === then.me ? 'You' : then.names[s] || 'Someone') : nameOf(s))

  // --- the computers move
  useEffect(() => {
    if (mode !== 'bot' || game.result || game.turn === 0) return
    const ac = new AbortController()
    const step = (a: Action) => setGame((g) => (g === game ? apply(g, isLegal(g, a) ? a : { t: 'draw' }) : g))
    askBot(viewFor(game, game.turn), level, { signal: ac.signal, minDelayMs: devBotDelay }).then(step, (err: Error) => {
      if (err.name !== 'AbortError') step({ t: 'draw' }) // worker failed: never stall the game
    })
    return () => ac.abort()
  }, [mode, game, level])

  // --- sounds: unlock on first gesture, quiet tap on every button
  useEffect(() => {
    const unlock = () => unlockAudio()
    const tap = (e: MouseEvent) => {
      const b = (e.target as HTMLElement).closest('button')
      if (b && !b.disabled && !b.dataset.silent) playSound('tap', { volume: 0.35 })
    }
    window.addEventListener('pointerdown', unlock, { once: true })
    window.addEventListener('click', tap, true)
    return () => {
      window.removeEventListener('pointerdown', unlock)
      window.removeEventListener('click', tap, true)
    }
  }, [])

  // --- what just happened: sounds and callouts
  const [bubbles, setBubbles] = useState<Record<Seat, { text: string; at: number }>>({})
  const say = useCallback((seat: Seat, text: string, ms = readMs(text)) => {
    const at = performance.now()
    setBubbles((b) => ({ ...b, [seat]: { text, at } }))
    setTimeout(() => setBubbles((b) => (b[seat]?.at === at ? Object.fromEntries(Object.entries(b).filter(([k]) => Number(k) !== seat)) : b)), ms)
  }, [])
  const step = view ? `${gameKey}#${view.ply}` : null
  const heard = useRef<string | null>(null)
  useEffect(() => {
    if (!view || !step || pending || heard.current === step) return
    const first = heard.current === null
    heard.current = step
    if (first && view.ply > 0) return // rejoined mid-game: old news
    for (const e of view.events) {
      if (e.k === 'deal') playSound('snip')
      else if (e.k === 'play') {
        if (!isOnline || e.seat !== you) playSound('drop', { rate: 1.1 }) // your own online card already made its sound
      } else if (e.k === 'draw') for (let i = 0; i < Math.min(e.n, 4); i++) setTimeout(() => playSound('tick', { volume: 0.8 }), i * 90)
      else if (e.k === 'out' && e.seat !== you) showToast(`${nameOf(e.seat)} left the game`)
      if (e.k === 'draw' && e.seat === me) haptic(e.n > 1 ? [14, 40, 14] : 10)
    }
    for (const [seat, text] of callouts(view)) say(seat, text)
  }, [step, pending])

  // --- game over: record once, show the card after a beat
  const overKey = over ? gameKey : null
  const sawPlaying = useRef<string | null>(null)
  useEffect(() => {
    if (view && !over) sawPlaying.current = gameKey
  }, [view, over, gameKey])
  const recorded = useRef<string | null>(null)

  // --- analytics: one start + one end per game. Online games are reported by the lowest seat only,
  // so each game counts once. Refs guard against effect re-runs (StrictMode, re-renders).
  const gameLevel = mode === 'bot' ? { level } : {}
  const started = useRef<{ key: string; at: number } | null>(null)
  const reporter = !isOnline || (!watching && view?.active.indexOf(true) === you)
  const startKey = view && !over && reporter && (isOnline ? view.ply === 0 : view.ply > 0) ? gameKey : null
  useEffect(() => {
    if (!startKey || started.current?.key === startKey) return
    started.current = { key: startKey, at: Date.now() }
    track('game_start', { mode, ...gameLevel })
  }, [startKey])
  // a game with a few moves played, left or replaced before it finished
  const abandon = () => {
    if (view && !over && reporter && view.ply >= 2) track('game_abandon', { mode, ...gameLevel, moves: view.ply })
  }
  useEffect(() => {
    if (!overKey || !result || !view || recorded.current === overKey) return
    if (sawPlaying.current !== overKey) return // joined an already-finished game
    recorded.current = overKey
    if (result.reason === 'stopped') return track('game_abandon', { mode, moves: view.ply })
    const w = result.winner
    if (started.current?.key === overKey)
      track('game_end', {
        mode,
        ...gameLevel,
        outcome: w === null ? 'draw' : mode === 'local' ? (['p1', 'p2', 'p3', 'p4'] as const)[w] : w === wasMe ? 'win' : 'loss',
        reason: result.reason,
        moves: view.ply,
        durationSec: (Date.now() - started.current.at) / 1000,
      })
    setTimeout(() => playOutcome(w, wasMe), 350)
    if (mode === 'local' || watching || (isOnline && !inGame)) return
    recordResult(mode === 'bot' ? 'bot' : 'online', w === null ? 'draw' : w === wasMe ? 'win' : 'loss', level)
    // only depends on the game ending
  }, [overKey])

  const [cardKey, setCardKey] = useState<string | null>(null)
  useEffect(() => {
    if (!overKey) return setCardKey(null)
    const t = setTimeout(() => setCardKey(overKey), reduce ? 400 : 900)
    return () => clearTimeout(t)
  }, [overKey])
  const showCard = cardKey !== null && cardKey === overKey

  // --- actions
  const [sheet, setSheet] = useState<SheetState | null>(null)
  const close = () => setSheet(null)

  const [toast, setToast] = useState<{ msg: string; id: number } | null>(null)
  const showToast = (msg: string) => {
    const id = Date.now()
    setToast({ msg, id })
    setTimeout(() => setToast((t) => (t?.id === id ? null : t)), readMs(msg, 1900))
  }

  useEffect(() => {
    if (badRoomLink) showToast("That room link doesn't look right")
    if (linkRoom) track('room_join') // opened an invite link
  }, [])

  // --- standing still: someone is away or out of time, or it's a break
  const hold = useHold({
    room: isOnline ? room : null,
    you,
    inGame: view?.active.filter(Boolean).length ?? 0,
    clockSkew: online.clockSkew,
    nameOf,
    say: online.hold,
    toast: showToast,
    noPause: !inGame,
    watching,
    onLeave: () => goHome(),
  })

  const newRound = (forMode: Mode = mode, players = getSettings().players) => {
    const n = forMode === 'local' ? players.local : players.bot
    setGame((g) => deal(n, nextSeat(Array.from({ length: MAX_SEATS }, (_, i) => i < n), g.starter)))
    setRound((r) => r + 1)
    setShownTo(null)
    freshGame()
  }

  // --- app updates: never reload mid-game
  const update = useUpdateStatus()
  const inProgress = isOnline ? room?.status === 'playing' && inGame : game.ply >= 2 && !over
  useEffect(() => setGameInProgress(inProgress), [inProgress])
  const tapUpdate = () => {
    if (!inProgress) return applyUpdate('patch')
    const onOk = () => {
      close()
      applyUpdate('patch')
    }
    setSheet({
      id: 'confirm',
      info: isOnline
        ? { title: 'Update now?', body: "The app reloads, so you'll drop out of this game for a moment and rejoin right after.", ok: 'Update', onOk }
        : { title: 'Restart to update?', body: 'Your current game will end.', ok: 'Update', onOk },
    })
  }

  const guard = (action: () => void, local?: Pick<ConfirmInfo, 'title' | 'ok'>) => {
    if (!inProgress) return action()
    const even = hold.stopped && !hold.paused && view!.active.filter(Boolean).length === 2 // they're not there to win it
    const go = () => {
      if (!isOnline) abandon() // online leaves are counted in exitOnline / goOnline
      action()
    }
    setSheet({
      id: 'confirm',
      info: isOnline
        ? even ? { title: 'Leave this game?', body: 'Nobody loses.', ok: 'Leave game', danger: true, onOk: go } : { title: 'Leave and forfeit?', body: 'Your cards go back under the market and you lose this game.', ok: 'Leave game', danger: true, onOk: go }
        : { title: 'Start a new game?', body: 'The game in progress will be lost.', ok: 'New game', ...local, onOk: go },
    })
  }

  const exitOnline = () => {
    if (!isOnline) return
    abandon()
    online.leave()
    group.leave()
    setCode(null)
  }
  const switchMode = (m: Mode) => {
    exitOnline()
    updateSettings({ mode: m })
    if (m !== 'online') newRound(m)
    close()
  }
  const pickMode = (m: Mode) => {
    if (m === 'online') return setSheet({ id: 'online' })
    if (m === mode) return close()
    guard(() => switchMode(m))
  }
  const pickLevel = (l: Level) => {
    if (l === level && mode === 'bot') return close()
    guard(() => {
      exitOnline()
      track('setting', { key: 'level', value: l })
      updateSettings({ level: l, mode: 'bot' })
      newRound('bot')
      close()
    })
  }
  const goOnline = (c: string, keepSheet: boolean) =>
    guard(() => {
      if (isOnline) {
        abandon()
        online.leave()
        group.leave()
      }
      setMatched(false)
      setCode(c)
      updateSettings({ mode: 'online' })
      setSheet(keepSheet ? { id: 'online' } : null)
      freshGame()
    })

  // --- Find a player
  const [keepLooking, setKeepLooking] = useState(false)
  const match = useMatchmaking(
    'whot',
    settings.clientId,
    (c, waited) => {
      track('match_found', { durationSec: waited })
      // a beat on "Found a player!" before the board takes over
      setTimeout(() => {
        exitOnline()
        setMatched(true)
        setCode(c)
        updateSettings({ mode: 'online' })
        setSheet((s) => (s?.id === 'online' ? null : s))
        freshGame()
        match.reset()
      }, reduce ? 250 : 800)
    },
    () => track('match_timeout'),
  )
  const searching = match.status !== 'idle'
  const startSearch = () => {
    setKeepLooking(false)
    match.start()
    track('match_seek')
    setSheet({ id: 'online' })
  }
  const findPlayer = () => guard(startSearch, { title: 'Find a player?', ok: 'Find a player' })
  const findAnother = () => {
    exitOnline()
    startSearch()
  }
  const stopSearch = () => {
    if (match.status === 'connecting' || match.status === 'seeking') {
      track('match_cancel', { durationSec: match.waitedSec })
      match.cancel()
    } else if (match.status !== 'matched') match.reset()
  }
  const searchToComputer = () => {
    if (match.status === 'connecting' || match.status === 'seeking') track('match_fallback_bot', { durationSec: match.waitedSec })
    match.cancel()
    switchMode('bot')
  }

  // back to all the games. Friends stay in the group, so they can pick what's next.
  const goHome = () => {
    if (hold.paused) return location.assign(`/?room=${code}`) // the game waits
    guard(
      () => {
        if (!friends) exitOnline()
        else if (inProgress || watching) online.leave()
        close()
        setTimeout(() => location.assign(friends ? `/?room=${code}` : '/'), 60) // let the goodbye reach the server
      },
      { title: 'Leave this game?', ok: 'Leave game' },
    )
  }

  const share = async () => {
    if (!code) return
    const url = roomLink(code)
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Whot', text: `Come play Whot with me. Room ${code}`, url })
        return
      } catch (e) {
        if ((e as Error).name === 'AbortError') return
      }
    }
    try {
      await navigator.clipboard.writeText(url)
      showToast('Link copied')
    } catch {
      showToast(url)
    }
  }

  const pickPlayers = (n: number) => {
    const key = mode === 'local' ? 'local' : 'bot'
    if (n === settings.players[key]) return
    guard(() => {
      const players = { ...settings.players, [key]: n }
      updateSettings({ players })
      newRound(mode, players)
      close()
    })
  }

  // --- your turn
  const coverKey = `${gameKey}:${view?.seat}`
  const faceUp = mode !== 'local' || over || shownTo === coverKey
  const yourTurn = !watching && !!view && !over && !pending && view.turn === view.seat && view.active[view.seat!]
  const canAct = yourTurn && faceUp && (!isOnline || (room?.status === 'playing' && online.link === 'open' && !hold.stopped))

  const act = (a: Action) => {
    if (!canAct) return
    if (isOnline) {
      setPending({ a, on: online.view })
      online.act(a)
      if (a.t === 'play') playSound('drop', { rate: 1.1 })
    } else setGame((g) => apply(g, a))
    haptic(10)
  }
  const tapCard = (card: number) => {
    if (!view || !canAct || !fits(view, card)) return
    if (DECK[card].shape === 'whot') return setSheet({ id: 'shape', card })
    act({ t: 'play', card })
  }
  // the turn can run out while the shape sheet is open
  useEffect(() => {
    if (!canAct) setSheet((s) => (s?.id === 'shape' ? null : s))
  }, [canAct])

  const [sortBy, setSortBy] = useState<SortBy>('none')
  const hand = useMemo(() => sorted(view?.hand ?? NO_CARDS, sortBy), [view?.hand, sortBy])

  const saveName = (who: 'me' | Seat, v: string) => {
    if (who === 'me') {
      updateSettings({ name: v })
      if (isOnline && !isMatched) {
        online.rename(v)
        group.rename(v)
      }
    } else setNames((n) => n.map((old, i) => (i === who ? v : old)))
    close()
  }

  // close the online sheet once the cards are dealt
  useEffect(() => {
    if (room?.status === 'playing') setSheet((s) => (s?.id === 'online' ? null : s))
  }, [room?.status])

  // --- reactions
  const here = (room?.seats ?? []).flatMap((s, seat) => (s && seat !== online.you ? [{ seat, name: s.name }] : []))
  const watch = useWatch(isOnline ? room : null, online.you, online.watch, !!room?.ready[you], showToast)
  const chat = useChat(online, room?.code ?? null, isMatched, watching ? (online.watch ?? null) : you, [...here, ...watch.people], (seat, text) => (isWatcher(seat) ? showToast(`${watch.nameOf(seat)}: ${text}`) : say(seat, text, seat === you ? OWN_MS : undefined)))

  // --- status line
  let statusText = ''
  let statusSeat: Seat | null = null
  const offline = !netOnline || online.link === 'offline'
  const roomFull = isOnline && !!online.error && !room
  useEffect(() => {
    if (roomFull) track('room_full')
  }, [roomFull])
  if (isOnline && offline && !over) statusText = "You're offline"
  else if (roomFull) statusText = 'Room is full'
  else if (isOnline && !room) statusText = 'Connecting…'
  else if (isOnline && room?.status === 'waiting') statusText = isMatched ? 'Waiting for opponent…' : 'Waiting for friends…'
  else if (result) {
    const w = result.winner
    statusSeat = w
    statusText = result.reason === 'stopped' ? 'Game ended' : w === null ? 'Draw' : w === wasMe ? 'You win!' : `${wasName(w)} wins!`
  } else if (isOnline && online.link !== 'open') statusText = 'Reconnecting…'
  else if (hold.status) statusText = hold.status
  else if (view) {
    const t = view.turn < 0 ? null : view.turn
    statusSeat = t
    statusText = t === null ? '' : t === me ? 'Your turn' : `${nameOf(t)}'s turn`
  }
  const deadline = isOnline && room?.status === 'playing' && room.turnDeadline ? room.turnDeadline - online.clockSkew : null

  // --- labels: everyone else sits round the table, clockwise from you
  const viewer = view?.seat ?? you
  const bubbleOf = (s: Seat) => chat.noteOf(s) ?? (bubbles[s]?.text ? <ReactionBubble key={bubbles[s].at} text={bubbles[s].text} /> : null)
  const cardsTag = (n: number) => (n === 1 ? 'Last card' : `${n} cards`)
  const opponents = [1, 2, 3]
    .map((i) => (viewer + i) % MAX_SEATS)
    .filter((s) => (isOnline ? !!room?.seats[s] : view?.active[s]))
    .map((s, i) => {
      const playing = !!view?.active[s]
      const away = isOnline && !room?.seats[s]?.connected
      const n = view?.counts[s] ?? 0
      const tag = away ? 'Away' : !view || room?.status === 'waiting' ? 'Ready' : over ? (room?.ready[s] ? 'Ready' : `Count ${result!.totals[s]}`) : playing ? cardsTag(n) : 'Next round'
      return {
        seat: s,
        node: (
          <NameLabel
            side={i % 2 ? 'right' : 'left'}
            tag={tag}
            name={nameOf(s)}
            tone={s}
            behind={playing && <MiniFan cards={n} theme={theme} />}
            muted={!!view && !over && !playing}
            active={over ? result!.winner === s : view?.turn === s}
            lively={mode === 'bot'}
            deadline={!over && view?.turn === s ? deadline : null}
            total={TURN_MS}
            onClick={mode === 'bot' ? () => setSheet({ id: 'difficulty' }) : mode === 'local' ? () => setSheet({ id: 'rename', who: s }) : undefined}
            ariaLabel={`${nameOf(s)}, ${tag}${mode === 'bot' ? '. Change the computer players' : mode === 'local' ? '. Rename' : ''}`}
            bubble={bubbleOf(s)}
          />
        ),
      }
    })
  const mine =
    mode === 'local'
      ? { name: names[viewer], onClick: () => setSheet({ id: 'rename', who: viewer }) }
      : isMatched || watching
        ? { name: room?.seats[you]?.name ?? '…', onClick: undefined }
        : { name: settings.name, onClick: () => setSheet({ id: 'rename', who: 'me' }) }
  const wins = isOnline && !isMatched ? room?.wins : undefined
  const chip = mode === 'bot' ? 'vs Computer' : mode === 'local' ? 'Pass & play' : ''

  // --- under the piles: the result, a "pass the phone" cover, or a wait for the next round
  let handOverlay: ReactNode = null
  if (result && showCard) {
    const w = result.winner
    const why = result.reason === 'stopped' ? 'Nobody won this one' : result.reason === 'forfeit' ? 'Everyone else left' : result.reason === 'count' ? 'Market finished, lowest count wins' : result.reason === 'draw' ? 'Market finished, counts tied' : ''
    const table = view!.active.flatMap((on, s) => (on ? [s] : [])).sort((a, b) => result.totals[a] - result.totals[b])
    const ready = room?.ready ?? []
    const others = room ? room.seats.filter((s, i) => s?.connected && i !== you).length : 0
    const asked = !!ready[you]
    const again = () => {
      online.rematch()
      track('rematch')
      freshGame()
    }
    const wants = room?.seats.findIndex((s, i) => s && i !== you && ready[i]) ?? -1
    const sub = !isOnline ? why : watch.next ?? (!others ? (isMatched ? 'Your opponent left' : 'Everyone else left the room') : asked ? 'Waiting for the others…' : wants >= 0 ? `${nameOf(wants)} wants another` : why || 'Another round?')
    const playAgain = { label: asked ? 'Waiting…' : 'Play again', off: isOnline && (asked || !others), run: isOnline ? again : () => newRound() }
    const [first, second] = !isOnline
      ? [playAgain, mode === 'bot' ? { label: 'Difficulty', off: false, run: () => setSheet({ id: 'difficulty' }) } : { label: 'Change mode', off: false, run: () => setSheet({ id: 'mode' }) }]
      : isMatched
        ? [{ label: 'Find another player', off: false, run: () => findAnother() }, { ...playAgain, label: asked ? 'Waiting…' : 'Rematch' }]
        : [watching || watch.out ? null : playAgain, { label: 'Leave', off: false, run: () => switchMode('bot') }]
    handOverlay = (
      <motion.div
        key="result"
        className="result linen-panel"
        initial={reduce ? { opacity: 0 } : { opacity: 0, y: 28, rotate: -0.6 }}
        animate={{ opacity: 1, y: 0, rotate: 0 }}
        exit={{ opacity: 0 }}
        transition={{ type: 'spring', stiffness: 360, damping: 30 }}
        role="status"
      >
        {isOnline && <div className="result-mine is-left">{bubbleOf(you)}</div>}
        <div className="result-text">
          <h2 className="result-title">{result.reason === 'stopped' ? 'Game ended' : w === null ? "It's a draw" : w === wasMe ? 'You win!' : `${wasName(w)} wins!`}</h2>
          {sub && <p className="result-sub">{sub}</p>}
        </div>
        <ul className="totals" aria-label="Points left in hand">
          {table.map((s) => (
            <li key={s} className={s === w ? 'is-winner' : undefined}>
              <span>{wasName(s)}</span> <strong>{result.totals[s]}</strong>
              {wins && <small>{wins[s] === 1 ? '1 win' : `${wins[s]} wins`}</small>}
            </li>
          ))}
        </ul>
        <div className="result-btns">
          <button type="button" className="btn" onClick={second.run} disabled={second.off}>
            {second.label}
          </button>
          {first && (
            <button type="button" className="btn is-primary" onClick={first.run} disabled={first.off}>
              {first.label}
            </button>
          )}
        </div>
        {friends && (
          <button type="button" className="link-btn switch-game" onClick={() => setSheet({ id: 'online' })}>
            Switch game
          </button>
        )}
      </motion.div>
    )
  } else if (!faceUp && view) {
    handOverlay = (
      <motion.button key={coverKey} type="button" className="cover linen-panel" onClick={() => setShownTo(coverKey)} initial={{ opacity: 0, y: reduce ? 0 : 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
        <strong>{game.ply === 0 ? `${names[viewer]} starts` : `Pass to ${names[viewer]}`}</strong>
        <span>Tap to see your cards</span>
      </motion.button>
    )
  } else if (isOnline && room?.status === 'playing' && !inGame && !watching) {
    handOverlay = (
      <motion.div key="next" className="cover linen-panel" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
        <strong>You're in the next round</strong>
        <span>Sit tight while they finish this one.</span>
      </motion.div>
    )
  }

  if (watching && view && !over)
    handOverlay = (
      <motion.div key="watch" className="cover linen-panel" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
        <strong>{watch.place}</strong>
        <span>Seats open up after each round.</span>
      </motion.div>
    )

  // --- overlay over the table for online setup states
  let overlay: ReactNode = null
  if (isOnline && !over && sheet?.id !== 'online') {
    if (offline && !room) {
      overlay = (
        <>
          <Offline />
          <button type="button" className="btn is-primary" onClick={() => switchMode('bot')}>
            Play vs Computer
          </button>
        </>
      )
    } else if (roomFull) {
      overlay = (
        <>
          <h3 className="overlay-title">That room is full</h3>
          <p className="sheet-text is-center">All four seats in {code} are taken.</p>
          <button type="button" className="btn" onClick={() => location.assign(`/?room=${code}`)}>
            Go to the group
          </button>
          <button type="button" className="btn is-primary" onClick={() => switchMode('bot')}>
            Play vs Computer
          </button>
        </>
      )
    } else if (!room) {
      overlay = <p className="overlay-title is-soft">Connecting…</p>
    } else if (room.status === 'waiting' && isMatched) {
      overlay = <MatchedWaiting key={code} onFindAnother={findAnother} />
    } else if (room.status === 'waiting' && code) {
      const here = room.seats.filter((s) => s?.connected).length
      const host = !watching && room.host === you
      overlay = (
        <>
          <p className="overlay-kicker">{here < 2 ? 'Waiting for friends' : `${here} at the table`}</p>
          <RoomCode code={code} />
          <div className="btn-row is-wide">
            <button type="button" className={`btn${here < 2 ? ' is-primary' : ''}`} onClick={share}>
              <ShareIcon /> Share
            </button>
            {here >= 2 && host && (
              <button type="button" className="btn is-primary" onClick={online.start}>
                Deal cards
              </button>
            )}
          </div>
          <p className="overlay-hint">
            {here < 2 ? 'Or they can tap Online and type the code.' : host ? (here < room.cap ? 'Deal now, or wait for more friends.' : 'The table is full.') : `${nameOf(room.host ?? 0)} deals when everyone's in.`}
          </p>
        </>
      )
    }
  }

  return (
    <div className="app" data-paused={hold.paused || undefined}>
      <main className="stage">
        <div className="controls">
          {isOnline ? (
            <RoomTag code={isMatched ? null : code} onClick={() => setSheet({ id: 'mode' })} />
          ) : (
            <button type="button" className="icon-btn" onClick={() => setSheet({ id: 'rules' })} aria-label="How to play">
              <HelpIcon />
            </button>
          )}
          <TurnStatus tone={statusSeat} text={statusText} />
          <button type="button" className="icon-btn is-menu" onClick={() => setSheet({ id: 'menu' })} aria-label="Menu">
            <MenuIcon />
          </button>
        </div>

        <Table
          view={view}
          theme={theme}
          hand={hand}
          faceUp={faceUp}
          canAct={canAct}
          gameKey={gameKey}
          opponents={opponents}
          onPlay={tapCard}
          onDraw={() => act({ t: 'draw' })}
          handOverlay={handOverlay}
          overlay={
            overlay && (
              <motion.div
                className="overlay-card linen-panel"
                initial={reduce ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ type: 'spring', stiffness: 380, damping: 30 }}
              >
                {overlay}
              </motion.div>
            )
          }
        />

        {hold.card}

        <div className="bottom">
          <NameLabel
            side="left"
            tag={mode === 'local' ? (view ? cardsTag(view.hand.length) : '') : view && watching && !over && view.active[viewer] ? cardsTag(view.counts[viewer]) : view && inGame && !over ? cardsTag(view.hand.length) : watching ? 'Ready' : 'You'}
            name={mine.name}
            tone={viewer}
            active={!!view && (over ? result!.winner === viewer : view.turn === viewer)}
            deadline={!over && view?.turn === viewer ? deadline : null}
            total={TURN_MS}
            onClick={mine.onClick}
            ariaLabel={`${mine.name}${mine.onClick ? '. Change name' : ''}`}
            bubble={showCard ? null : bubbleOf(viewer)}
          />
          <div className="chip-row">
            {hand.length > 1 && faceUp && !over && <button
              type="button"
              className="mode-chip is-sort"
              onClick={() => {
                setSortBy(NEXT_SORT[sortBy])
                track('sort', { mode })
              }}
              aria-label={`Sort your cards by ${NEXT_SORT[sortBy]}`}
            >
              Sort
            </button>}
            {update === 'none' ? (
              !isOnline && (
                <button type="button" className="mode-chip" onClick={() => setSheet({ id: 'mode' })}>
                  <span className="chip-text">{chip}</span>
                  <ChevronIcon />
                </button>
              )
            ) : (
              <button type="button" className="update-patch" onClick={tapUpdate} aria-label="Update ready. Tap to update the app">
                <UpdateIcon />
                Update ready
              </button>
            )}
            {watch.chip}
            {isOnline && <ChatButton disabled={!room || !chat.people.length} onClick={() => setSheet({ id: 'reactions' })} />}
          </div>
        </div>
      </main>

      <AnimatePresence>
        {sheet?.id === 'menu' && (
          <Menu
            key="menu"
            title="Whot"
            game="whot"
            levels={LEVEL_INFO}
            players={settings.players}
            rules={<Rules theme={theme} />}
            settings={settings}
            mode={mode}
            canNewGame={!isOnline}
            hold={hold.button && { ...hold.button, run: () => (hold.button!.run(), close()) }}
            onHome={goHome}
            onNewGame={() =>
              guard(() => {
                newRound()
                close()
              })
            }
            onMode={pickMode}
            onLevel={pickLevel}
            onPlayers={pickPlayers}
            matched={isMatched}
            onRename={(n) => {
              updateSettings({ name: n })
              if (isOnline && !isMatched) {
                online.rename(n)
                group.rename(n)
              }
            }}
            onClose={close}
          />
        )}
        {sheet?.id === 'mode' && <ModeSheet key="mode" mode={mode} onPick={pickMode} onClose={close} />}
        {sheet?.id === 'difficulty' && <DifficultySheet key="difficulty" level={level} info={LEVEL_INFO} players={settings.players.bot} onPick={pickLevel} onPlayers={pickPlayers} onClose={close} />}
        {sheet?.id === 'rules' && <RulesSheet key="rules" theme={theme} onClose={close} />}
        {sheet?.id === 'shape' && (
          <ShapeSheet
            key="shape"
            theme={theme}
            held={(s: Shape) => hand.filter((c) => DECK[c].shape === s).length}
            onPick={(shape) => {
              close()
              act({ t: 'play', card: sheet.card, shape })
            }}
            onClose={close}
          />
        )}
        {sheet?.id === 'rename' && (
          <RenameSheet
            key="rename"
            title={sheet.who === 'me' ? 'Your name' : `Rename ${names[sheet.who]}`}
            value={sheet.who === 'me' ? settings.name : names[sheet.who]}
            onSave={(v) => saveName(sheet.who, v)}
            onClose={close}
          />
        )}
        {sheet?.id === 'confirm' && <ConfirmSheet key="confirm" info={sheet.info} onClose={close} />}
        {sheet?.id === 'online' && (
          <OnlineSheet
            key="online"
            offline={!netOnline}
            code={isOnline ? code : null}
            waiting={room?.status !== 'playing'}
            matched={isMatched}
            theme={theme}
            pieces={pieces}
            inviteText="Send this to friends. Up to four can play."
            createText="Get a code to share. 2 to 4 players."
            group={group.link && <GroupPanel link={group.link} game="whot" onPick={group.pick} />}
            search={
              searching ? (
                <MatchSearch
                  match={match}
                  theme={theme}
                  pieces={pieces}
                  fallbackAfter={MATCH_WAIT_S}
                  keepLooking={keepLooking}
                  onKeepLooking={() => setKeepLooking(true)}
                  onCancel={() => {
                    stopSearch()
                    close()
                  }}
                  onComputer={searchToComputer}
                  onRetry={startSearch}
                />
              ) : null
            }
            onFind={findPlayer}
            onCreate={() => {
              track('room_create')
              goOnline(randomCode(), true)
            }}
            onJoin={(c) => {
              track('room_join')
              goOnline(c, false)
            }}
            onShare={share}
            onLeave={() => guard(() => switchMode('bot'))}
            onClose={() => {
              stopSearch()
              close()
            }}
          />
        )}
        {sheet?.id === 'reactions' && <ChatSheet key="reactions" defaults={REACTIONS} cooling={chat.cooling} people={chat.people} onSend={(t) => chat.send(t) && close()} onVoice={watching ? undefined : (c) => (chat.sendVoice(c), close())} isMuted={chat.isMuted} onMute={chat.setMute} onReport={chat.report} onClose={close} />}
      </AnimatePresence>

      <motion.div
        className="update-veil linen"
        aria-hidden
        initial={{ opacity: justUpdated ? 1 : 0 }}
        animate={{ opacity: update === 'applying' ? 1 : 0 }}
        transition={{ duration: update === 'applying' ? 0.4 : 0.6, ease: 'easeInOut' }}
        style={{ pointerEvents: update === 'applying' ? 'auto' : 'none' }}
      >
        {update === 'applying' && <span className="update-veil-text">Updating…</span>}
      </motion.div>

      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast.id}
            className="toast linen-panel"
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8 }}
            role="status"
          >
            {toast.msg}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
