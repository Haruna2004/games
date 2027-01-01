// Stitch Four: one game screen + sheets. Wires vs Computer, Pass & play and Online.
import { useHold } from '@kit/ui/useHold'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import {
  canPlay, fromMoves, isOver, lastMove, newGame, other, play, undo, validMoves,
  type GameState, type Player,
} from '../shared/game'
import { REACTIONS, TURN_MS, normalizeCode, randomCode, type EndReason } from '../shared/protocol'
import { haptic, playSound, unlockAudio } from '@kit/lib/sound'
import { askBot, type Level } from './bot/client'
import { track } from '@kit/lib/analytics'
import { useNetworkOnline } from '@kit/lib/hooks'
import { LEVEL_INFO } from './lib/levels'
import { recordResult, updateSettings, useSettings, type Mode } from './lib/settings'
import { useTheme } from '@kit/lib/theme'
import { useMatchmaking } from '@kit/net/lobby'
import { useGroup } from '@kit/net/useGroup'
import { readRoomFromUrl, roomLink, useOnlineRoom } from './net/online'
import { Board } from './ui/Board'
import { ConfirmSheet, DifficultySheet, ModeSheet, RenameSheet, type ConfirmInfo } from './ui/Dialogs'
import { ChevronIcon, MenuIcon, ShareIcon, UndoIcon, UpdateIcon } from '@kit/ui/icons'
import { getPieceSprite } from './render/pieces'
import { Menu } from './ui/Menu'
import { useChat } from '@kit/net/useChat'
import { ChatButton, RoomTag } from '@kit/ui/ChatButton'
import { OWN_MS, readMs } from '@kit/shared/chat'
import { ChatSheet } from '@kit/ui/ChatSheet'
import { isWatcher, useWatch } from '@kit/ui/useWatch'
import { NameLabel, ReactionBubble } from './ui/NameLabel'
import { MatchSearch, MatchedWaiting } from '@kit/ui/MatchSearch'
import { GroupPanel } from '@kit/ui/GroupPanel'
import { Offline, OnlineSheet, RoomCode, type Pieces } from '@kit/ui/OnlineSheet'
import { TurnStatus } from './ui/TurnStatus'
import { applyUpdate, freshGame, justUpdated, setGameInProgress, useUpdateStatus } from '@kit/lib/pwa'
import './App.css'

// ?room=CODE joins online straight away; the URL is cleaned so it isn't shared by accident.
// The room is kept per tab so a reload rejoins the same game.
const ROOM_KEY = 'stitchfour:room'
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
const MATCH_KEY = 'stitchfour:matched'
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

// Dev-only screenshot helpers: ?moves=3,3,4&mode=local
const devParams = import.meta.env.DEV ? new URLSearchParams(location.search) : null
const devMoves = devParams?.get('moves')?.split(',').filter(Boolean).map(Number) ?? []
const devMode = devParams?.get('mode') as Mode | null
const devBotDelay = Number(devParams?.get('botDelay')) || undefined
// ?timer=15 fakes an online turn clock with 15s left on the active label
const devDeadline = devParams?.get('timer') ? Date.now() + Number(devParams.get('timer')) * 1000 : null
// ?matchWait=3 offers the computer after 3s of looking instead of 30s
const MATCH_WAIT_S = Number(devParams?.get('matchWait')) || 30

// The app always opens vs Computer unless a room link was used.
updateSettings({ mode: initialRoom ? 'online' : devMode === 'local' ? 'local' : 'bot' })

function initialGame(): GameState {
  try {
    return fromMoves(devMoves, 1)
  } catch {
    return newGame(1)
  }
}

const pieces: Pieces = (theme, size, dpr) => ([1, 2] as Player[]).map((p) => getPieceSprite(p, theme, size, dpr))

type SheetState =
  | { id: 'menu' | 'mode' | 'online' | 'difficulty' | 'reactions' }
  | { id: 'rename'; who: 'me' | Player }
  | { id: 'confirm'; info: ConfirmInfo }

interface Outcome {
  winner: Player | 0
  reason: EndReason
}

const playerAt = (s: GameState, i: number): Player => (i % 2 === 0 ? s.starter : other(s.starter))
const WIN_BUZZ = [24, 50, 24, 50, 70]

function playOutcome(o: Outcome, me: Player | null) {
  if (o.winner === 0) playSound('draw')
  else if (me === null || o.winner === me) {
    playSound('win')
    haptic(WIN_BUZZ)
  } else {
    playSound('lose')
    haptic(40)
  }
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
  const [game, setGame] = useState<GameState>(initialGame)
  const [round, setRound] = useState(0)
  const [names, setNames] = useState<Record<Player, string>>({ 1: 'Red', 2: 'Gold' })

  // --- online game
  const online = useOnlineRoom(isOnline ? code : null, settings.name, settings.clientId)
  const room = online.room
  const watching = isOnline && !!room && online.you === null
  const you: Player = online.you ?? 1 // watching: seen from the first seat
  const opp = other(you)
  const oppSeat = room?.seats[opp] ?? null
  // matched games: anonymous, server-assigned names on both labels, no renames
  const isMatched = isOnline && (room ? room.anonymous : matched)
  const oppName = oppSeat?.name ?? (isMatched ? 'Your opponent' : 'Friend')
  const myName = isMatched || watching ? (room?.seats[you]?.name ?? '…') : settings.name
  // seats can change hands while the result is still up, so it goes by who sat there during the round
  const sat = useRef<{ round: number; me: Player | null; names: Record<Player, string> } | null>(null)
  if (isOnline && room?.status === 'playing') sat.current = { round: room.round, me: online.you, names: { 1: room.seats[1]?.name ?? '', 2: room.seats[2]?.name ?? '' } }
  const then = room?.status === 'over' && sat.current?.round === room.round ? sat.current : null
  const winnerName = (w: Player) => (then?.names[w] || room?.seats[w]?.name) ?? oppName
  // friends stay together from game to game
  const friends = isOnline && !!room && !room.anonymous
  const group = useGroup(friends ? code : null, 'stitchfour')

  // optimistic move so your piece drops instantly; cleared by the next server state
  const [pending, setPending] = useState<{ ply: number; col: number } | null>(null)
  useEffect(() => setPending(null), [room])
  const onlineState = useMemo(() => {
    if (!room) return newGame(1)
    const moves = pending && pending.ply === room.moves.length ? [...room.moves, pending.col] : room.moves
    try {
      return fromMoves(moves, room.starter)
    } catch {
      return fromMoves(room.moves, room.starter)
    }
  }, [room, pending])

  const state = isOnline ? onlineState : game
  const over = isOnline ? room?.status === 'over' : isOver(game)
  const outcome: Outcome | null = !over
    ? null
    : isOnline && room?.result
      ? room.result
      : { winner: state.winner, reason: state.draw ? 'draw' : 'four' }
  const me: Player | null = mode === 'bot' ? 1 : isOnline ? (then ? then.me : online.you) : null
  const thinking = mode === 'bot' && !over && game.turn === 2

  // --- the Computer moves
  useEffect(() => {
    if (mode !== 'bot' || isOver(game) || game.turn !== 2) return
    const ac = new AbortController()
    askBot(game.moves, level, { signal: ac.signal, minDelayMs: devBotDelay }).then(
      (col) => setGame((g) => (g === game && canPlay(g, col) ? play(g, col) : g)),
      (err: Error) => {
        if (err.name === 'AbortError') return
        // worker failed: fall back to any legal move so the game never stalls
        setGame((g) => {
          const opts = validMoves(g)
          return g === game && opts.length ? play(g, opts[Math.floor(Math.random() * opts.length)]) : g
        })
      },
    )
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

  const latest = useRef({ state, over, outcome, me })
  latest.current = { state, over, outcome, me }
  const onLand = useCallback((col: number, row: number) => {
    playSound('drop', { rate: 1 + row * 0.04 })
    haptic(10)
    const L = latest.current
    const lm = lastMove(L.state)
    if (L.over && L.outcome && lm && lm.col === col && lm.row === row) playOutcome(L.outcome, L.me)
  }, [])

  // --- game over: record once, show the card after the win thread has had a moment
  const overKey = !over ? null : isOnline ? `o:${code}:${room?.round}` : `l:${round}`
  const sawPlaying = useRef<string | null>(null)
  useEffect(() => {
    if (isOnline && room?.status === 'playing') sawPlaying.current = `o:${code}:${room.round}`
  }, [isOnline, room, code])
  const recorded = useRef<string | null>(null)

  // --- analytics: one start + one end per game. Online games are reported by seat 1 only,
  // so each game counts once. Refs guard against effect re-runs (StrictMode, re-renders).
  const gameLevel = mode === 'bot' ? { level } : {}
  const started = useRef<{ key: string; at: number } | null>(null)
  const startKey = isOnline ? (online.you === 1 && room?.status === 'playing' && room.moves.length === 0 ? `o:${code}:${room.round}` : null) : game.moves.length > 0 ? `l:${round}` : null
  useEffect(() => {
    if (!startKey || started.current?.key === startKey) return
    started.current = { key: startKey, at: Date.now() }
    track('game_start', { mode, ...gameLevel })
  }, [startKey])
  const trackEnd = (o: Outcome) => {
    if (started.current?.key !== overKey) return // not a game we reported the start of
    const res = o.winner === 0 ? 'draw' : mode === 'local' ? (o.winner === 1 ? 'p1' : 'p2') : o.winner === me ? 'win' : 'loss'
    track('game_end', {
      mode,
      ...gameLevel,
      outcome: res,
      reason: o.reason,
      moves: state.moves.length,
      durationSec: (Date.now() - started.current.at) / 1000,
    })
  }
  // a game with 2+ moves left or replaced before it finished
  const abandon = () => {
    const moves = isOnline ? (online.you === 1 && room?.status === 'playing' ? room.moves.length : 0) : isOver(game) ? 0 : game.moves.length
    if (moves >= 2) track('game_abandon', { mode, ...gameLevel, moves })
  }
  useEffect(() => {
    if (!overKey || !outcome || recorded.current === overKey) return
    if (isOnline && sawPlaying.current !== overKey) return // joined an already-finished game
    recorded.current = overKey
    if (outcome.reason === 'stopped') return track('game_abandon', { mode, moves: state.moves.length })
    trackEnd(outcome)
    const quick = outcome.reason === 'timeout' || outcome.reason === 'forfeit'
    if (quick) playOutcome(outcome, me)
    if (mode === 'local' || watching) return
    const res = outcome.winner === 0 ? 'draw' : outcome.winner === me ? 'win' : 'loss'
    recordResult(mode === 'bot' ? 'bot' : 'online', res, level)
    // only depends on the game ending
  }, [overKey])

  const [cardKey, setCardKey] = useState<string | null>(null)
  useEffect(() => {
    if (!overKey) return setCardKey(null)
    const quick = outcome?.reason === 'timeout' || outcome?.reason === 'forfeit' || outcome?.reason === 'stopped'
    const t = setTimeout(() => setCardKey(overKey), quick ? 250 : reduce ? 500 : 1150)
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

  // --- standing still: your friend is away or out of time, or it's a break
  const hold = useHold({
    room: isOnline ? room : null,
    you,
    inGame: 2,
    clockSkew: online.clockSkew,
    nameOf: (s) => (s === online.you ? 'You' : (room?.seats[s as Player]?.name ?? oppName)),
    say: online.hold,
    toast: showToast,
    watching,
    onLeave: () => goHome(),
  })

  const newRound = useCallback(() => {
    setGame((g) => newGame(other(g.starter)))
    setRound((r) => r + 1)
    playSound('snip')
    freshGame()
  }, [])

  // --- app updates: never reload mid-game
  const update = useUpdateStatus()
  const gameBusy = isOnline ? room?.status === 'playing' && !watching : game.moves.length > 0 && !isOver(game)
  useEffect(() => setGameInProgress(gameBusy), [gameBusy])
  const tapUpdate = () => {
    if (!gameBusy) return applyUpdate('patch')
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

  const inProgress = isOnline ? room?.status === 'playing' && !watching : game.moves.length >= 2 && !isOver(game)
  const guard = (action: () => void, local?: Pick<ConfirmInfo, 'title' | 'ok'>) => {
    if (!inProgress) return action()
    const go = () => {
      if (!isOnline) abandon() // online leaves are counted in exitOnline / goOnline
      action()
    }
    setSheet({
      id: 'confirm',
      info: isOnline
        ? hold.stopped && !hold.paused ? { title: 'Leave this game?', body: 'Nobody loses.', ok: 'Leave game', danger: true, onOk: go } : { title: 'Leave and forfeit?', body: `${oppName} wins this game if you leave now.`, ok: 'Leave game', danger: true, onOk: go }
        : { title: 'Start a new game?', body: 'The game in progress will be unpicked.', ok: 'New game', ...local, onOk: go },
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
    newRound()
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
      newRound()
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
    'stitchfour',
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
        await navigator.share({ title: 'Stitch Four', text: `Play Connect Four with me on Stitch Four. Room ${code}`, url })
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

  const undoPlies = useMemo(() => {
    if (isOnline || isOver(game)) return 0
    if (mode === 'local') return game.moves.length ? 1 : 0
    // back to just before your last move (drops the Computer's reply, or aborts its thinking)
    for (let i = game.moves.length - 1; i >= 0; i--) if (playerAt(game, i) === 1) return game.moves.length - i
    return 0
  }, [isOnline, mode, game])
  const doUndo = () => {
    if (!undoPlies) return
    setGame((g) => undo(g, undoPlies))
    playSound('undo')
    track('undo', { mode })
  }

  const onColumn = (col: number) => {
    if (isOnline) {
      if (!room || pending) return
      setPending({ ply: room.moves.length, col })
      online.move(col)
      return
    }
    setGame((g) => (canPlay(g, col) ? play(g, col) : g))
  }

  const saveName = (who: 'me' | Player, v: string) => {
    if (who === 'me') {
      updateSettings({ name: v })
      if (isOnline && !isMatched) {
        online.rename(v)
        group.rename(v)
      }
    } else setNames((n) => ({ ...n, [who]: v }))
    close()
  }

  // close the online sheet once a friend arrives
  useEffect(() => {
    if (room?.status === 'playing') setSheet((s) => (s?.id === 'online' ? null : s))
  }, [room?.status])

  // --- reactions
  const [bubbles, setBubbles] = useState<Record<number, { text: string; at: number }>>({})
  const say = (from: number, text: string, ms = readMs(text)) => {
    const at = performance.now()
    setBubbles((b) => ({ ...b, [from]: { text, at } }))
    setTimeout(() => setBubbles((b) => (b[from]?.at === at ? Object.fromEntries(Object.entries(b).filter(([k]) => Number(k) !== from)) : b)), ms)
  }
  const here = ([1, 2] as const).flatMap((seat) => (room?.seats[seat] && seat !== online.you ? [{ seat, name: room.seats[seat].name }] : []))
  const watch = useWatch(isOnline ? room : null, online.you, online.watch, !!room?.rematch[you], showToast)
  const chat = useChat(online, room?.code ?? null, isMatched, watching ? (online.watch ?? null) : you, [...here, ...watch.people], (from, text) => (isWatcher(from) ? showToast(`${watch.nameOf(from)}: ${text}`) : say(from, text, from === online.you ? OWN_MS : undefined)))

  // --- status line
  let statusText: string
  let statusPlayer: Player | null = state.turn
  const offline = !netOnline || online.link === 'offline'
  const roomFull = isOnline && !!online.error && !room
  useEffect(() => {
    if (roomFull) track('room_full')
  }, [roomFull])
  if (isOnline && offline && !over) {
    statusText = "You're offline"
    statusPlayer = null
  } else if (roomFull) {
    statusText = 'Room is full'
    statusPlayer = null
  } else if (isOnline && !room) {
    statusText = 'Connecting…'
    statusPlayer = null
  } else if (isOnline && room?.status === 'waiting') {
    statusText = isMatched ? 'Waiting for opponent…' : 'Waiting for friend…'
    statusPlayer = null
  } else if (outcome) {
    const w = outcome.winner
    statusPlayer = w || null
    statusText =
      outcome.reason === 'stopped' ? 'Game ended' : w === 0 ? 'Draw' : w === me ? 'You win!' : mode === 'bot' ? 'Computer wins' : mode === 'local' ? `${names[w]} wins!` : `${winnerName(w)} wins`
  } else if (isOnline && online.link !== 'open') {
    statusText = 'Reconnecting…'
  } else if (hold.status) {
    statusText = hold.status
    statusPlayer = null
  } else {
    const t = state.turn
    statusText = mode === 'bot' ? (t === 1 ? 'Your turn' : "Computer's turn") : mode === 'local' ? `${names[t]}'s turn` : t === online.you ? 'Your turn' : `${room?.seats[t]?.name ?? oppName}'s turn`
  }
  const deadline = isOnline && room?.status === 'playing' && room.turnDeadline ? room.turnDeadline - online.clockSkew : devDeadline

  const interactive =
    !over &&
    (mode === 'bot'
      ? game.turn === 1
      : mode === 'local'
        ? true
        : !watching && room?.status === 'playing' && online.link === 'open' && !hold.stopped && onlineState.turn === you && !pending)

  // --- labels
  const activeFor = (p: Player) =>
    outcome ? outcome.winner === p : isOnline ? room?.status === 'playing' && state.turn === p : state.turn === p
  const bubbleFor = (p: Player) =>
    isOnline ? (chat.noteOf(p) ?? (bubbles[p]?.text ? <ReactionBubble key={bubbles[p].at} text={bubbles[p].text} /> : null)) : null

  const colour = (p: Player) => (p === 1 ? 'Red' : 'Gold')
  const left =
    mode === 'local'
      ? { name: names[1], player: 1 as Player, onClick: () => setSheet({ id: 'rename', who: 1 }), aria: `Rename ${names[1]}` }
      : isMatched || watching
        ? { name: myName, player: you, onClick: undefined, aria: watching ? myName : `You, ${myName}. A random name for this match` }
        : { name: settings.name, player: isOnline ? you : (1 as Player), onClick: () => setSheet({ id: 'rename', who: 'me' }), aria: `You, ${settings.name}. Change your name` }
  const right =
    mode === 'local'
      ? { tag: colour(2), name: names[2], player: 2 as Player, onClick: () => setSheet({ id: 'rename', who: 2 }), aria: `Rename ${names[2]}` }
      : mode === 'bot'
        ? {
            tag: colour(2),
            name: 'Computer',
            player: 2 as Player,
            onClick: () => setSheet({ id: 'difficulty' }),
            aria: `Computer, ${LEVEL_INFO[level].label}. Change difficulty`,
          }
        : {
            tag: oppSeat && !oppSeat.connected ? 'Away' : colour(opp),
            name: oppSeat?.name ?? (isMatched ? 'Joining…' : 'Waiting…'),
            player: opp,
            onClick: undefined,
            aria: oppSeat ? `${oppSeat.name}${oppSeat.connected ? '' : ', disconnected'}` : isMatched ? 'Waiting for your opponent' : 'Waiting for friend',
          }

  // friend rooms: running head-to-head score, shown once a game has finished
  const tally = isOnline && !isMatched && room?.score ? room.score : null
  const score =
    tally && tally[1] + tally[2] + tally.draws > 0
      ? {
          text: `${tally[you]}\u2009–\u2009${tally[opp]}`,
          draws: tally.draws,
          aria: `Score: ${watching ? myName : 'you'} ${tally[you]}, ${oppSeat?.name ?? 'friend'} ${tally[opp]}${tally.draws ? `, ${tally.draws} drawn` : ''}`,
        }
      : null

  const chip = mode === 'bot' ? `vs Computer · ${LEVEL_INFO[level].label}` : mode === 'local' ? 'Pass & play' : ''

  // --- result card
  let card: {
    title: string
    sub: string
    primary: string | null
    primaryOff?: boolean
    onPrimary: () => void
    secondary: string
    secondaryOff?: boolean
    onSecondary: () => void
  } | null = null
  if (outcome) {
    const w = outcome.winner
    if (mode === 'bot') {
      const rec = settings.stats.bot[level]
      card = {
        title: w === 1 ? 'You win!' : w === 2 ? 'Computer wins' : "It's a draw",
        sub: `${LEVEL_INFO[level].emoji} ${LEVEL_INFO[level].label} · ${rec.wins}W ${rec.losses}L ${rec.draws}D`,
        primary: 'Play again',
        onPrimary: newRound,
        secondary: 'Difficulty',
        onSecondary: () => setSheet({ id: 'difficulty' }),
      }
    } else if (mode === 'local') {
      card = {
        title: w ? `${names[w]} wins!` : "It's a draw",
        sub: `${names[other(game.starter)]} starts next`,
        primary: 'Play again',
        onPrimary: newRound,
        secondary: 'Change mode',
        onSecondary: () => setSheet({ id: 'mode' }),
      }
    } else if (room) {
      const why = outcome.reason === 'timeout' ? ' — time out' : outcome.reason === 'forfeit' ? ' — forfeit' : ''
      const mine = room.rematch[you]
      const theirs = room.rematch[opp]
      const askRematch = () => {
        online.rematch()
        track('rematch')
        freshGame()
      }
      const opts = {
        title:
          outcome.reason === 'stopped'
            ? 'Game ended'
            : w === 0
            ? "It's a draw"
            : w === me
              ? `You win${why || '!'}`
              : outcome.reason === 'timeout' && me !== null
                ? 'Out of time'
                : outcome.reason === 'forfeit' && me !== null
                  ? 'Game forfeited'
                  : `${winnerName(w)} wins`,
        sub: watch.next ? watch.next.replace('Play again', 'Rematch') : !oppSeat
          ? `${oppName} left the ${isMatched ? 'game' : 'room'}`
          : mine
            ? `Waiting for ${isMatched ? oppName : 'friend'}…`
            : theirs
              ? `${oppName} wants a rematch`
              : oppSeat.connected
                ? 'Fancy another?'
                : `${oppName} is reconnecting…`,
      }
      // friend rooms: lead with the running score
      if (score) opts.sub = `Score ${score.text}${score.draws ? `, ${score.draws === 1 ? '1 draw' : `${score.draws} draws`}` : ''} · ${opts.sub}`
      card = isMatched
        ? // a stranger: finding someone new comes first, a rematch needs both to agree
          { ...opts, primary: 'Find another player', onPrimary: findAnother, secondary: mine ? 'Waiting…' : 'Rematch', secondaryOff: mine || !oppSeat, onSecondary: askRematch }
        : { ...opts, primary: watching || watch.out ? null : mine ? 'Waiting…' : 'Rematch', primaryOff: mine || !oppSeat, onPrimary: askRematch, secondary: 'Leave', onSecondary: () => switchMode('bot') }
    }
  }

  // --- overlay over the board for online setup states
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
          <p className="sheet-text is-center">Two players are already stitching away in {code}.</p>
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
      overlay = (
        <>
          <p className="overlay-kicker">Waiting for a friend</p>
          <RoomCode code={code} />
          <button type="button" className="btn is-primary" onClick={share}>
            <ShareIcon /> Share link
          </button>
          <p className="overlay-hint">Or they can tap Online, then Join, and type the code.</p>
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
            <button type="button" className="icon-btn" onClick={doUndo} disabled={!undoPlies} aria-label="Undo" data-silent>
              <UndoIcon />
            </button>
          )}
          <TurnStatus player={statusPlayer} text={statusText} />
          <button type="button" className="icon-btn is-menu" onClick={() => setSheet({ id: 'menu' })} aria-label="Menu">
            <MenuIcon />
          </button>
        </div>

        <div className="opp">
          <NameLabel
            side="left"
            tag={right.tag}
            name={right.name}
            player={right.player}
            active={activeFor(right.player)}
            lively={thinking}
            deadline={!over && state.turn === right.player ? deadline : null}
            total={TURN_MS}
            onClick={right.onClick}
            ariaLabel={right.aria}
            bubble={bubbleFor(right.player)}
          />
        </div>

        <div className="board-wrap">
          <Board state={state} theme={theme} interactive={interactive} onColumn={onColumn} onLand={onLand} />
          <AnimatePresence>
            {overlay && (
              <motion.div
                key="overlay"
                className="board-overlay"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.25 }}
              >
                <motion.div
                  className="overlay-card linen-panel"
                  initial={reduce ? false : { y: 12, scale: 0.97 }}
                  animate={{ y: 0, scale: 1 }}
                  transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                >
                  {overlay}
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {hold.card}

        <div className="bottom">
          <AnimatePresence mode="wait" initial={false}>
            {showCard && card ? (
              <motion.div
                key="card"
                className="result linen-panel"
                initial={reduce ? { opacity: 0 } : { opacity: 0, y: 28, rotate: -0.6 }}
                animate={{ opacity: 1, y: 0, rotate: 0 }}
                exit={reduce ? { opacity: 0 } : { opacity: 0, y: 20 }}
                transition={{ type: 'spring', stiffness: 360, damping: 30 }}
                role="status"
              >
                {isOnline && <div className="result-mine is-left">{bubbleFor(you)}</div>}
                <div className="result-text">
                  <h2 className="result-title">{card.title}</h2>
                  <p className="result-sub">{card.sub}</p>
                </div>
                <div className="result-btns">
                  <button type="button" className="btn" onClick={card.onSecondary} disabled={card.secondaryOff}>
                    {card.secondary}
                  </button>
                  {card.primary && (
                    <button type="button" className="btn is-primary" onClick={card.onPrimary} disabled={card.primaryOff} data-silent>
                      {card.primary}
                    </button>
                  )}
                  {isOnline && <ChatButton disabled={!room || !chat.people.length} onClick={() => setSheet({ id: 'reactions' })} />}
                </div>
                {friends && (
                  <button type="button" className="link-btn switch-game" onClick={() => setSheet({ id: 'online' })}>
                    Switch game
                  </button>
                )}
              </motion.div>
            ) : (
              <motion.div
                key="labels"
                className="bottom-inner"
                initial={reduce ? { opacity: 0 } : { opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduce ? { opacity: 0 } : { opacity: 0, y: 14 }}
                transition={{ duration: 0.2 }}
              >
                  <NameLabel
                    side="left"
                    tag={colour(left.player)}
                    name={left.name}
                    player={left.player}
                    active={activeFor(left.player)}
                    deadline={!over && state.turn === left.player ? deadline : null}
                    total={TURN_MS}
                    onClick={left.onClick}
                    ariaLabel={left.aria}
                    bubble={bubbleFor(left.player)}
                  />
                  {score ? (
                    <span className="score" role="status" aria-label={score.aria}>
                      <AnimatePresence mode="popLayout" initial={false}>
                        <motion.span
                          key={score.text}
                          className="score-nums"
                          initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.5, y: -6 }}
                          animate={{ opacity: 1, scale: 1, y: 0 }}
                          exit={{ opacity: 0, scale: 0.8 }}
                          transition={{ type: 'spring', stiffness: 520, damping: 20 }}
                        >
                          {score.text}
                        </motion.span>
                      </AnimatePresence>
                      {score.draws > 0 && <span className="score-draws">{score.draws === 1 ? '1 draw' : `${score.draws} draws`}</span>}
                    </span>
                  ) : null}
                <div className="chip-row">
                  {watch.chip}
                  {isOnline ? (
                    <ChatButton disabled={!room || !chat.people.length} onClick={() => setSheet({ id: 'reactions' })} />
                  ) : (
                    <button type="button" className="mode-chip" onClick={() => setSheet({ id: 'mode' })}>
                      {chip}
                      <ChevronIcon />
                    </button>
                  )}
                  <AnimatePresence>
                    {update !== 'none' && (
                      <motion.button
                        key="update"
                        type="button"
                        className="update-patch"
                        onClick={tapUpdate}
                        aria-label="Update ready. Tap to update the app"
                        initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.6, rotate: -8 }}
                        animate={{ opacity: 1, scale: 1, rotate: -1.5 }}
                        exit={{ opacity: 0, scale: 0.85 }}
                        transition={{ type: 'spring', stiffness: 420, damping: 22 }}
                        whileTap={reduce ? undefined : { scale: 0.95 }}
                      >
                        <UpdateIcon />
                        Update ready
                      </motion.button>
                    )}
                  </AnimatePresence>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </main>

      <AnimatePresence>
        {sheet?.id === 'menu' && (
          <Menu
            key="menu"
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
        {sheet?.id === 'difficulty' && <DifficultySheet key="difficulty" level={level} onPick={pickLevel} onClose={close} />}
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
            inviteText="Send this to a friend. The game starts when they join."
            createText="Get a code to send to a friend."
            group={group.link && <GroupPanel link={group.link} game="stitchfour" onPick={group.pick} />}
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
