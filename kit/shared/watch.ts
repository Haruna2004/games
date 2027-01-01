// More friends than seats: the rest watch, and take turns at the table.
export const WATCH_MAX = 30
export const WATCH_SEAT = 10 // people watching are numbered from here, where players have their seat

export interface Watcher {
  seat: number // WATCH_SEAT and up
  name: string
}

export interface WatchState {
  watchers: Watcher[] // in the order they'll sit down
  out: number[] // after a round: the seats that go to the first ones waiting. The winner stays.
}

const ORDINAL = new Intl.PluralRules('en', { type: 'ordinal' })
const ENDING: Record<string, string> = { one: 'st', two: 'nd', few: 'rd', other: 'th' }
/** Your place, from 0, in words. */
export const placeInLine = (i: number) => (i < 1 ? "You're next" : `${i + 1}${ENDING[ORDINAL.select(i + 1)]} in line`)
