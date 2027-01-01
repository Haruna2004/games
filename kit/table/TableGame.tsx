// One screen for every table game: vs Computer, Pass & play, Online and friend groups.
// A game brings its rules and its board (see def.ts); every mode ends up as a View, so the board never cares which it is.
import { useHold } from '../ui/useHold'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { track } from '../lib/analytics'
import { useNetworkOnline } from '../lib/hooks'
import { applyUpdate, freshGame, justUpdated, setGameInProgress, useUpdateStatus } from '../lib/pwa'
import type { Level, Mode } from '../lib/settings'
import { haptic, playSound, unlockAudio } from '../lib/sound'
import { useTheme } from '../lib/theme'
import { gameUrl } from '../net/group'
import { useMatchmaking } from '../net/lobby'
import { useTableRoom } from '../net/room'
import { useGroup } from '../net/useGroup'
import { GAMES, type MatchGameId, type OnlineGameId } from '../shared/games'
import { randomCode } from '../shared/rooms'
import { OWN_MS, readMs } from '../shared/chat'
import { REACTIONS, TABLE_PARTIES, nextSeat, type Seat, type TableGameId, type TableState, type TableView } from '../shared/table'
import { GroupPanel } from '../ui/GroupPanel'
import { ChevronIcon, HelpIcon, MenuIcon, ShareIcon, UndoIcon, UpdateIcon } from '../ui/icons'
import { MatchSearch, MatchedWaiting } from '../ui/MatchSearch'
import { Offline, OnlineSheet, RoomCode } from '../ui/OnlineSheet'
import { Sheet } from '../ui/Sheet'
import type { TableDef } from './def'
import { ConfirmSheet, DifficultySheet, ModeSheet, RenameSheet, type ConfirmInfo } from './Dialogs'
import { Menu } from './Menu'
import { useChat } from '../net/useChat'
import { ChatButton, RoomTag } from '../ui/ChatButton'
import { ChatSheet } from '../ui/ChatSheet'
import { isWatcher, useWatch } from '../ui/useWatch'
import { NameLabel, ReactionBubble } from './NameLabel'
import { openSession } from './session'
import { TurnStatus } from './TurnStatus'
import './shell.css'
import './table.css'

const MATCH_WAIT_S = 30 // then the computer is offered instead

type SheetState = { id: 'menu' | 'mode' | 'online' | 'difficulty' | 'reactions' | 'rules' } | { id: 'rename'; who: 'me' | Seat } | { id: 'confirm'; info: ConfirmInfo }

const WIN_BUZZ = [24, 50, 24, 50, 70]
function playOutcome(winner: Seat | null, me: Seat | null, plain: boolean) {
  if (plain ? false : winner === null) playSound('draw')
  else if (plain || me === null || winner === me) {
    playSound('win')
    haptic(WIN_BUZZ)
  } else {
    playSound('lose')
    haptic(40)
  }
}

/** Builds a game's app. Call once, at start-up: it reads the address bar. */
export function tableGame<S extends TableState, A, V extends TableView>(def: TableDef<S, A, V>) {
  const { rules, settings: store } = def
  const { getSettings, updateSettings, useSettings, recordResult } = store
  const session = openSession(def.id)
  const seats = Array.from({ length: rules.seats }, (_, i) => i)
  const title = GAMES[def.id].name
  // without a room the app opens vs Computer, or whatever way to play comes first
  const HOME = (Object.keys(def.modes ?? { bot: 0 }) as Mode[])[0]
  const modeWords = { alone: !!def.alone, friendsOnly: def.friendsOnly, modes: def.modes }
  const oneMode = Object.keys(def.modes ?? {}).length === 1
  const min = rules.min ?? 2
  const SAVED = `${def.id}:game`
  const kept = (() => {
    try {
      return def.save ? def.save(JSON.parse(localStorage.getItem(SAVED) || 'null')) : null
    } catch {
      return null
    }
  })()
  updateSettings({ mode: session.code ? 'online' : HOME })

  const sizeFor = (mode: Mode, players = getSettings().players) => (def.sizes ? (mode === 'local' ? players.local : players.bot) : mode === 'bot' && !def.bots ? 1 : 2)
  const deal = (n: number, starter: Seat) => def.deal?.() ?? rules.newGame(seats.map((i) => i < n), starter)
  const idle = rules.view(deal(2, 0), null) // an empty table, while waiting for people

  return function TableGame() {
    const settings = useSettings()
    const theme = useTheme(settings.theme)
    const reduce = useReducedMotion() ?? false
    const netOnline = useNetworkOnline()
    const level = settings.level

    const [code, setCode] = useState<string | null>(session.code)
    const [matched, setMatched] = useState(session.matched)
    const mode: Mode = settings.mode === 'online' && !code ? HOME : settings.mode
    const isOnline = mode === 'online'
    useEffect(() => session.remember(isOnline ? code : null, matched), [isOnline, code, matched])

    // --- local game (vs Computer / Pass & play)
    const [game, setGame] = useState<S>(() => kept ?? deal(sizeFor(mode), 0))
    useEffect(() => {
      if (!def.save || mode !== 'bot') return
      try {
        localStorage.setItem(SAVED, JSON.stringify(game))
      } catch {
        // storage full or blocked: it just won't be here next time
      }
    }, [game, mode])
    const [past, setPast] = useState<S[]>([])
    const [round, setRound] = useState(0)
    const [names, setNames] = useState(() => seats.map((i) => `Player ${i + 1}`))
    // pass & play: whose things are showing. Anyone else gets a "pass the phone" cover first.
    const [shownTo, setShownTo] = useState<string | null>(null)
    const play = (g: S, a: A, seat = g.turn) => {
      if (rules.live) return setGame((now) => (rules.legal(now, seat, a) ? rules.apply(now, seat, a) : now)) // two hands at once
      if (!rules.legal(g, seat, a)) return
      if (def.undo) setPast((p) => [...p, g])
      setGame(rules.apply(g, seat, a))
    }

    // --- online game
    const online = useTableRoom<S, A, V>(TABLE_PARTIES[def.id as TableGameId], isOnline ? code : null, settings.name, settings.clientId, rules)
    const room = online.room
    const watching = isOnline && !!room && online.you === null
    // watching: the table is seen from the first seat that's taken
    const you: Seat = watching ? Math.max(0, room!.seats.findIndex(Boolean)) : isOnline ? (online.you ?? 0) : 0
    const isMatched = isOnline && (room ? room.anonymous : matched) // server-assigned names, no renames
    // names outlive their seats, so "Ada wins" still reads right after Ada leaves
    const [seatNames, setSeatNames] = useState<string[]>([])
    useEffect(() => {
      if (room) setSeatNames((old) => room.seats.map((s, i) => s?.name ?? old[i]))
    }, [room])

    // friends stay together from game to game
    const friends = isOnline && !!room && !room.anonymous
    const group = useGroup(friends ? code : null, def.id as OnlineGameId)

    // your own action shows at once; the next server state replaces it
    const [pending, setPending] = useState<V | null>(null)
    useEffect(() => setPending(null), [room, online.link])
    // no answer at all: give the turn back rather than leave the table locked
    useEffect(() => {
      if (!pending) return
      const id = setTimeout(() => setPending(null), 4000)
      return () => clearTimeout(id)
    }, [pending])

    const view: V | null = useMemo(() => {
      if (!isOnline) return rules.view(game, mode === 'local' ? (game.result || rules.live ? null : game.turn) : 0)
      return pending ?? online.view
    }, [isOnline, mode, game, online.view, pending])

    const result = view?.result ?? null
    const over = !!result
    const me: Seat | null = mode === 'local' || watching ? null : you
    const alone = mode === 'bot' && (!def.bots || (!!def.alone && settings.players.bot === 1))
    const plain = alone || !!def.together // nobody beats anybody
    const gameKey = isOnline ? `o:${code}:${room?.round ?? 0}` : `l:${round}`
    const inGame = !watching && !!view && view.active[you]
    const nameOf = (s: Seat) =>
      mode === 'local' ? names[s] : s === me ? 'You' : mode === 'bot' ? def.bots![s - 1] : (room?.seats[s]?.name ?? seatNames[s] ?? 'Someone')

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
      const seen = rules.view(game, game.turn)
      def.bot!(seen, level, ac.signal).then(
        (a) => play(game, rules.legal(game, game.turn, a) ? a : def.fallback!(seen)),
        (err: Error) => err.name !== 'AbortError' && play(game, def.fallback!(seen)), // worker failed: never stall the game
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

    // --- what just happened: sounds and callouts
    const [toast, setToast] = useState<{ msg: string; id: number } | null>(null)
    const showToast = useCallback((msg: string) => {
      const id = Date.now()
      setToast({ msg, id })
      setTimeout(() => setToast((t) => (t?.id === id ? null : t)), readMs(msg, 2100))
    }, [])
    const [bubbles, setBubbles] = useState<Record<Seat, { text: string; at: number }>>({})
    const say = useCallback((seat: Seat, text: string, ms = readMs(text)) => {
      const at = performance.now()
      setBubbles((b) => ({ ...b, [seat]: { text, at } }))
      setTimeout(() => setBubbles((b) => (b[seat]?.at === at ? Object.fromEntries(Object.entries(b).filter(([k]) => Number(k) !== seat)) : b)), ms)
    }, [])
    const step = view ? `${gameKey}#${view.ply}` : null
    const heard = useRef<{ step: string; ply: number } | null>(null)
    const mine = useRef(false) // the next change is your own online move
    useEffect(() => {
      if (!view || !step || heard.current?.step === step) return
      const last = heard.current
      heard.current = { step, ply: view.ply }
      if (!last && view.ply > 0) return // rejoined mid-game: old news
      if (last?.step.split('#')[0] === gameKey && view.ply < last.ply) return // took a move back
      if (view.ply === 0) return last || !def.save ? playSound('snip') : undefined
      def.react(view, { me, quiet: mine.current && !pending, say, toast: showToast, nameOf })
      mine.current = !!pending
    }, [step, pending])

    // --- game over: record once, show the card after a beat
    const overKey = over ? gameKey : null
    const sawPlaying = useRef<string | null>(null)
    useEffect(() => {
      if (view && !over) sawPlaying.current = gameKey
    }, [view, over, gameKey])
    const recorded = useRef<string | null>(null)

    // --- analytics: one start + one end per game. Online games are reported by the lowest seat only.
    const playMode = alone ? 'solo' : mode
    const gameLevel = mode === 'bot' && !alone && def.levels ? { level } : {}
    const started = useRef<{ key: string; at: number } | null>(null)
    const reporter = !isOnline || (!watching && view?.active.indexOf(true) === you)
    const startKey = view && !over && reporter && (isOnline ? view.ply === 0 : view.ply > 0) ? gameKey : null
    useEffect(() => {
      if (!startKey || started.current?.key === startKey) return
      started.current = { key: startKey, at: Date.now() }
      track('game_start', { mode: playMode, ...gameLevel })
    }, [startKey])
    const abandon = () => {
      if (view && !over && reporter && view.ply >= 2) track('game_abandon', { mode: playMode, ...gameLevel, moves: view.ply })
    }
    useEffect(() => {
      if (!overKey || !result || !view || recorded.current === overKey) return
      if (sawPlaying.current !== overKey) return // joined an already-finished game
      recorded.current = overKey
      if (result.reason === 'stopped') return track('game_abandon', { mode: playMode, moves: view.ply })
      const w = result.winner
      if (started.current?.key === overKey)
        track('game_end', {
          mode: playMode,
          ...gameLevel,
          outcome: plain ? 'done' : w === null ? 'draw' : mode === 'local' ? (['p1', 'p2', 'p3', 'p4'] as const)[w] : w === wasMe ? 'win' : 'loss',
          reason: result.reason,
          moves: view.ply,
          durationSec: (Date.now() - started.current.at) / 1000,
        })
      setTimeout(() => playOutcome(w, def.together ? null : wasMe, plain), 350)
      if (mode === 'local' || watching || plain || (isOnline && !inGame && w !== wasMe)) return
      recordResult(mode === 'bot' ? 'bot' : 'online', w === null ? 'draw' : w === wasMe ? 'win' : 'loss', def.levels ? level : 'medium')
      // only depends on the game ending
    }, [overKey])

    const [cardKey, setCardKey] = useState<string | null>(null)
    useEffect(() => {
      if (!overKey) return setCardKey(null)
      const t = setTimeout(() => setCardKey(overKey), reduce ? 400 : 1100)
      return () => clearTimeout(t)
    }, [overKey])
    const showCard = cardKey !== null && cardKey === overKey

    // --- actions
    const [sheet, setSheet] = useState<SheetState | null>(() => (!session.code && HOME !== 'bot' ? { id: oneMode ? 'online' : 'mode' } : null)) // no computer: ask how to play
    const close = () => setSheet(null)
    useEffect(() => {
      if (session.badLink) showToast("That room link doesn't look right")
      if (session.fromLink) track('room_join') // opened an invite link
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
      noPause: rules.noPause || !inGame,
      watching,
      onLeave: () => goHome(),
    })

    const newRound = (forMode: Mode = mode, players = getSettings().players) => {
      const n = sizeFor(forMode, players)
      setGame((g) => deal(n, nextSeat(seats.map((i) => i < n), g.starter)))
      setPast([])
      setPending(null)
      setRound((r) => r + 1)
      setShownTo(null)
      freshGame()
    }

    const canUndo = !!def.undo && !isOnline && past.length > 0 && !over && (mode === 'local' || past.some((g) => g.turn === 0))
    const undo = () => {
      // against the computer, go back to your own last turn
      let i = past.length - 1
      while (i > 0 && ((mode === 'bot' && past[i].turn !== 0) || def.midTurn?.(past[i]))) i--
      setGame(past[i])
      setPast(past.slice(0, i))
      playSound('undo')
      track('undo', { mode })
    }

    // --- app updates: never reload mid-game
    const update = useUpdateStatus()
    const inProgress = isOnline ? room?.status === 'playing' && inGame : game.ply >= 2 && !over
    useEffect(() => setGameInProgress(inProgress), [inProgress])
    const tapUpdate = () => {
      if (!inProgress || (def.save && mode === 'bot')) return applyUpdate('patch')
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

    const safe = !!def.save && mode === 'bot' // it will still be here when they come back
    const guard = (action: () => void, local?: Pick<ConfirmInfo, 'title' | 'ok'>, again = false) => {
      if (!inProgress || (safe && !again)) return action()
      const even = hold.stopped && !hold.paused && view!.active.filter(Boolean).length === 2 // they're not there to win it
      const go = () => {
        if (!isOnline) abandon() // online leaves are counted in exitOnline / goOnline
        action()
      }
      setSheet({
        id: 'confirm',
        info: isOnline
          ? even ? { title: 'Leave this game?', body: 'Nobody loses.', ok: 'Leave game', danger: true, onOk: go } : { title: 'Leave and forfeit?', body: def.words.forfeit, ok: 'Leave game', danger: true, onOk: go }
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
      if (m !== 'online' && !(m === 'bot' && def.save)) newRound(m) // a kept game is still there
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
      def.id as MatchGameId, // never started for friends-only games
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
      switchMode(HOME)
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
      const url = location.origin + gameUrl(def.id as OnlineGameId, code)
      if (navigator.share) {
        try {
          await navigator.share({ title, text: `${def.words.share} Room ${code}`, url })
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
    const covered = !!def.secret && mode === 'local' && !over && shownTo !== coverKey
    const yourTurn = !watching && !!view && !over && !pending && (rules.live ? view.seat === null || view.active[view.seat] : view.turn === view.seat && view.active[view.seat])
    const canAct = yourTurn && !covered && (!isOnline || (room?.status === 'playing' && online.link === 'open' && !hold.stopped))

    const act = (a: A, seat?: Seat) => {
      if (!view) return
      if (!isOnline) return canAct ? play(game, a, seat) : undefined
      if (room?.status !== 'playing' || online.link !== 'open' || hold.stopped) return
      online.act(a)
      if (canAct && def.optimistic) setPending(def.optimistic(view, a))
    }
    // nothing to choose: done for you, slowly enough to follow
    useEffect(() => {
      const only = canAct && view ? def.auto?.(view) : null
      if (!only) return
      const t = setTimeout(() => act(only.a), only.after)
      return () => clearTimeout(t)
    }, [canAct, view])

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

    // close the online sheet once the game is on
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
    if (isOnline && !code) statusText = ''
    else if (isOnline && offline && !over) statusText = "You're offline"
    else if (roomFull) statusText = 'Room is full'
    else if (isOnline && !room) statusText = 'Connecting…'
    else if (isOnline && room?.status === 'waiting') statusText = isMatched ? 'Waiting for opponent…' : 'Waiting for friends…'
    else if (result) {
      const w = result.winner
      statusSeat = w
      statusText = result.reason === 'stopped' ? 'Game ended' : plain ? def.finish!(view!, showToast).title : w === null ? 'Draw' : w === wasMe ? 'You win!' : `${wasName(w)} wins!`
    } else if (isOnline && online.link !== 'open') statusText = 'Reconnecting…'
    else if (hold.status) statusText = hold.status
    else if (view) {
      const t = pending ? null : view.turn
      statusSeat = t
      if (def.status) statusSeat = null
      statusText = t === null ? '' : def.status ? def.status(view, me, nameOf) : alone ? def.alone! : t === me ? 'Your turn' : `${nameOf(t)}'s turn`
    }
    const deadline = isOnline && room?.status === 'playing' && room.turnDeadline ? room.turnDeadline - online.clockSkew : null

    // --- labels: everyone else sits round the table, clockwise from you
    const shown = view ?? idle
    const viewer = isOnline ? you : mode === 'bot' ? 0 : over ? (result!.winner ?? 0) : shown.turn
    const bubbleOf = (s: Seat) => chat.noteOf(s) ?? (bubbles[s]?.text ? <ReactionBubble key={bubbles[s].at} text={bubbles[s].text} /> : null)
    const label = (s: Seat, side: 'left' | 'right', name: string, tag: string, more: { muted?: boolean; onClick?: () => void; hint?: string }) => (
      <NameLabel
        key={s}
        side={side}
        tag={tag}
        name={name}
        tone={def.tone(shown, s)}
        swatch={def.swatch?.(shown, s, theme)}
        muted={more.muted}
        active={!!view && (over ? result!.winner === s : !def.together && view.turn === s)}
        lively={mode === 'bot' && s !== 0}
        deadline={!over && !rules.live && view?.turn === s ? deadline : null}
        total={rules.turnMs}
        onClick={more.onClick}
        ariaLabel={`${name}, ${tag}${more.onClick ? `. ${more.hint}` : ''}`}
        bubble={isOnline && showCard && s === you ? null : bubbleOf(s)}
      />
    )
    const opponents = seats
      .slice(1)
      .map((i) => (viewer + i) % rules.seats)
      .filter((s) => (isOnline ? !!room?.seats[s] : shown.active[s]))
      .map((s, i, all) => {
        const playing = !!view?.active[s]
        const tag = isOnline && !room?.seats[s]?.connected ? 'Away' : !view || room?.status === 'waiting' || (over && room?.ready[s]) ? 'Ready' : playing || over ? def.tag(view, s) : 'Next round'
        return (
          <div key={s} className={`opp${all.length > 1 && i === all.length - 1 ? ' is-last' : ''}`}>
            {label(s, i % 2 ? 'right' : 'left', nameOf(s), tag, {
              muted: !!view && !over && !playing,
              onClick: mode === 'bot' ? () => setSheet({ id: 'difficulty' }) : mode === 'local' ? () => setSheet({ id: 'rename', who: s }) : undefined,
              hint: mode === 'bot' ? 'Change the computer' : 'Rename',
            })}
          </div>
        )
      })
    const myTag = watching && !(view?.active[viewer] && room?.status !== 'waiting') ? (room?.status === 'waiting' ? 'Ready' : 'Next round') : view && (inGame || watching || !isOnline) && room?.status !== 'waiting' ? def.tag(view, viewer) : 'You'
    const myLabel =
      mode === 'local'
        ? label(viewer, 'left', names[viewer], myTag, { onClick: () => setSheet({ id: 'rename', who: viewer }), hint: 'Rename' })
        : isMatched || watching
          ? label(viewer, 'left', room?.seats[you]?.name ?? '…', watching && room?.seats[you]?.connected === false ? 'Away' : myTag, {})
          : label(viewer, 'left', settings.name, myTag, { onClick: () => setSheet({ id: 'rename', who: 'me' }), hint: 'Change name' })

    const chip = def.modes?.[mode]?.label ?? (alone ? 'Alone' : mode === 'bot' ? 'vs Computer' : mode === 'local' ? 'Pass & play' : '')

    // --- the result
    let card: ReactNode = null
    if (result && showCard && view) {
      const w = result.winner
      const stopped = result.reason === 'stopped'
      const end = stopped ? { title: 'Game ended', text: 'Nobody won this one', button: undefined } : plain ? def.finish!(view, showToast) : null
      const why = end ? end.text : def.reason(view, wasName)
      const totals = alone ? undefined : def.totals?.(view)
      const wins = isOnline && !isMatched && !def.together ? room?.wins : undefined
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
      const playAgain = { label: asked ? 'Waiting…' : (end?.button?.label ?? 'Play again'), off: isOnline && (asked || !others), run: isOnline ? again : (end?.button?.run ?? (() => newRound())) }
      const [first, second] = !isOnline
        ? [playAgain, oneMode ? { label: 'All games', off: false, run: () => goHome() } : mode === 'bot' && !def.bots ? { label: 'Play together', off: false, run: () => setSheet({ id: 'online' }) } : mode === 'bot' ? { label: def.levels && !def.alone ? 'Difficulty' : 'Players', off: false, run: () => setSheet({ id: 'difficulty' }) } : { label: 'Change mode', off: false, run: () => setSheet({ id: 'mode' }) }]
        : isMatched
          ? [{ label: 'Find another player', off: false, run: () => findAnother() }, { ...playAgain, label: asked ? 'Waiting…' : 'Rematch' }]
          : [watching || watch.out ? null : playAgain, { label: 'Leave', off: false, run: () => switchMode(HOME) }]
      card = (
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
            <h2 className="result-title">{end ? end.title : w === null ? "It's a draw" : w === wasMe ? 'You win!' : `${wasName(w)} wins!`}</h2>
            {sub && <p className="result-sub">{sub}</p>}
          </div>
          {(totals || (wins && result.winner !== null)) && (
            <ul className="totals" aria-label={totals ? 'Scores' : 'Games won'}>
              {(totals ?? seats.filter((s) => room?.seats[s]).map((seat) => ({ seat, n: wins![seat] }))).map(({ seat, n }) => (
                <li key={seat} className={seat === w ? 'is-winner' : undefined}>
                  <span>{totals ? wasName(seat) : nameOf(seat)}</span> <strong>{n}</strong>
                  {(!totals || wins) && <small>{totals ? (wins![seat] === 1 ? '1 win' : `${wins![seat]} wins`) : n === 1 ? 'win' : 'wins'}</small>}
                </li>
              ))}
            </ul>
          )}
          <div className="result-btns">
            <button type="button" className="btn" onClick={second.run} disabled={second.off}>
              {second.label}
            </button>
            {first && (
              <button type="button" className="btn is-primary" onClick={first.run} disabled={first.off}>
                {first.label}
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
      )
    }

    // --- pass the phone, or wait for the next round
    let cover: ReactNode = null
    if (covered && view)
      cover = (
        <button key={coverKey} type="button" className="cover linen-panel" onClick={() => setShownTo(coverKey)}>
          <strong>{game.ply === 0 ? `${names[game.turn]} starts` : `Pass to ${names[game.turn]}`}</strong>
          <span>Tap when you're ready</span>
        </button>
      )
    else if (isOnline && room?.status === 'playing' && !inGame && !watching)
      cover = (
        <div className="cover linen-panel">
          <strong>You're in the next round</strong>
          <span>Watch them finish this one.</span>
        </div>
      )

    // --- overlay over the table for online setup states
    let overlay: ReactNode = null
    if (isOnline && !over && sheet?.id !== 'online') {
      if (!code) {
        overlay = (
          <>
            <h3 className="overlay-title">{title}</h3>
            <p className="sheet-text is-center">{def.words.create}</p>
            <button type="button" className="btn is-primary" onClick={() => setSheet({ id: 'online' })}>
              Play with friends
            </button>
          </>
        )
      } else if (offline && !room) {
        overlay = (
          <>
            <Offline />
            <button type="button" className="btn is-primary" onClick={() => switchMode(HOME)}>
              {HOME === 'local' ? 'Play on one phone' : def.bots ? 'Play vs Computer' : HOME === 'bot' ? 'Play alone' : 'OK'}
            </button>
          </>
        )
      } else if (roomFull) {
        overlay = (
          <>
            <h3 className="overlay-title">That room is full</h3>
            <p className="sheet-text is-center">Every seat in {code} is taken.</p>
            <button type="button" className="btn" onClick={() => location.assign(`/?room=${code}`)}>
              Go to the group
            </button>
            <button type="button" className="btn is-primary" onClick={() => switchMode(HOME)}>
              {HOME === 'local' ? 'Play on one phone' : def.bots ? 'Play vs Computer' : HOME === 'bot' ? 'Play alone' : 'OK'}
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
              <button type="button" className={`btn${here < min ? ' is-primary' : ''}`} onClick={share}>
                <ShareIcon /> Share
              </button>
              {here >= min && host && (
                <button type="button" className="btn is-primary" onClick={online.start}>
                  Start game
                </button>
              )}
            </div>
            <p className="overlay-hint">
              {here > 1 && here < min ? `It takes ${min} or more. Share the code with someone else.` : here < 2 ? 'Or they can tap Online and type the code.' : host ? (here < room.cap ? 'Start now, or wait for more friends.' : 'The table is full.') : `${nameOf(room.host ?? 0)} starts when everyone's in.`}
            </p>
          </>
        )
      }
    }

    return (
      <div className="app" data-game={def.id} data-alone={alone || undefined} data-paused={hold.paused || undefined}>
        <main className="stage">
          <div className="controls">
            {isOnline && code ? (
              <RoomTag code={isMatched ? null : code} onClick={() => setSheet({ id: oneMode ? 'online' : 'mode' })} />
            ) : def.undo ? (
              <button type="button" className="icon-btn" onClick={undo} disabled={!canUndo} aria-label="Take back a move" data-silent>
                <UndoIcon />
              </button>
            ) : (
              <button type="button" className="icon-btn" onClick={() => setSheet({ id: 'rules' })} aria-label="How to play">
                <HelpIcon />
              </button>
            )}
            <TurnStatus tone={statusSeat === null ? null : def.tone(shown, statusSeat)} text={statusText} />
            <button type="button" className="icon-btn is-menu" onClick={() => setSheet({ id: 'menu' })} aria-label="Menu">
              <MenuIcon />
            </button>
          </div>

          <def.Board
            view={shown}
            gameKey={gameKey}
            theme={theme}
            me={mode === 'local' ? null : viewer}
            online={isOnline}
            canAct={canAct}
            deadline={deadline}
            act={act}
            restart={() => guard(() => newRound(), undefined, true)}
            nameOf={nameOf}
            toast={showToast}
            opponents={opponents}
            cover={cover}
            over={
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

          <div className="bottom">
            {myLabel}
            <div className="chip-row">
              {update === 'none' ? (
                !isOnline && !oneMode && (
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
              {isOnline && !card && <ChatButton disabled={!room || !chat.people.length} onClick={() => setSheet({ id: 'reactions' })} />}
            </div>
          </div>
          {hold.card}
          <AnimatePresence>{card && <div className="tt-result">{card}</div>}</AnimatePresence>
        </main>

        <AnimatePresence>
          {sheet?.id === 'menu' && (
            <Menu
              key="menu"
              title={title}
              game={def.id}
              levels={def.levels}
              players={def.sizes && settings.players}
              rules={<def.Help theme={theme} />}
              settings={settings}
              mode={mode}
              solo={(alone && !def.bots) || !!def.together}
              words={modeWords}
              best={def.bots && settings.best}
              canNewGame={!isOnline && !def.fixed}
              hold={hold.button && { ...hold.button, run: () => (hold.button!.run(), close()) }}
              onHome={goHome}
              onNewGame={() =>
                guard(() => {
                  newRound()
                  close()
                }, undefined, true)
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
          {sheet?.id === 'mode' && <ModeSheet key="mode" mode={mode} words={modeWords} onPick={pickMode} onClose={close} />}
          {sheet?.id === 'difficulty' && <DifficultySheet key="difficulty" level={level} info={def.levels} players={def.sizes && settings.players.bot} alone={!!def.alone} onPick={pickLevel} onPlayers={pickPlayers} onClose={close} />}
          {sheet?.id === 'rules' && (
            <Sheet key="rules" title="How to play" onClose={close}>
              <def.Help theme={theme} />
            </Sheet>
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
              pieces={def.pieces}
              inviteText={def.words.invite}
              createText={def.words.create}
              group={group.link && <GroupPanel link={group.link} game={def.id as OnlineGameId} onPick={group.pick} />}
              search={
                searching ? (
                  <MatchSearch
                    match={match}
                    theme={theme}
                    pieces={def.pieces}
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
              onFind={def.friendsOnly ? undefined : findPlayer}
              onCreate={() => {
                track('room_create')
                goOnline(randomCode(), true)
              }}
              onJoin={(c) => {
                track('room_join')
                goOnline(c, false)
              }}
              onShare={share}
              onLeave={() => guard(() => switchMode(HOME))}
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
}
