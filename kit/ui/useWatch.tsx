// Watching, and taking turns at the table: what to say about it. The same in every game.
import { useEffect, useRef, type ReactNode } from 'react'
import type { Person } from '../net/useChat'
import { WATCH_SEAT, placeInLine, type WatchState } from '../shared/watch'
import './watch.css'

interface Room extends WatchState {
  status: string
  round: number
}

export interface WatchUI {
  watching: boolean
  /** "You're next", while watching. */
  place: string
  /** After this round your seat goes to someone who has waited. */
  out: boolean
  /** What the result card says about who's next, if friends are waiting. */
  next: string | null
  people: Person[] // the others watching
  nameOf: (watcher: number) => string
  /** "Watching, you're next", or for players "3 watching". */
  chip: ReactNode
}

export function useWatch(room: Room | null, you: number | null, watch: number | undefined, asked: boolean, toast: (msg: string) => void): WatchUI {
  const watchers = room?.watchers ?? []
  const out = room?.out ?? []
  const watching = !!room && you === null
  const place = watchers.findIndex((w) => w.seat === watch)
  const mine = you === null ? -1 : out.indexOf(you)

  const was = useRef<boolean | null>(null)
  useEffect(() => {
    if (!room) return void (was.current = null)
    if (was.current === true && !watching) toast("You're in") // the other way, the chip and the result card say it
    was.current = watching
  }, [!room, watching])

  const coming = watchers.slice(0, out.length).map((w) => w.name)
  const names = coming.length > 2 ? `${coming.length} friends` : coming.join(' and ')
  const next =
    room?.status !== 'over' || !watchers.length
      ? null
      : watching
        ? place < out.length ? "You're up next" : placeInLine(place - out.length)
        : mine >= 0
          ? `${watchers[mine].name} plays next. You're back in line.`
          : out.length
            ? `${names} ${coming.length > 1 ? 'play' : 'plays'} next. ${asked ? 'Starting…' : 'Tap Play again to stay.'}`
            : null
  return {
    watching,
    place: watching ? placeInLine(place) : '',
    out: mine >= 0,
    next,
    people: watchers.filter((w) => w.seat !== watch),
    nameOf: (s) => (s === watch ? 'You' : (watchers.find((w) => w.seat === s)?.name ?? 'Someone')),
    chip: watching ? (
      <span className="watch-chip is-me" role="status">
        <small>Watching</small> {placeInLine(place)}
      </span>
    ) : watchers.length ? (
      <span className="watch-chip">{watchers.length} watching</span>
    ) : null,
  }
}
export const isWatcher = (seat: number) => seat >= WATCH_SEAT
