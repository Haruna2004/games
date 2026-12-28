// Klondike: build the four suits from ace to king. One card at a time from the pile, as many times round as you like.
import type { Rand, Rules, TableState, TableView } from '../../../kit/shared/table'

/** 0 to 51: suit * 13 + rank. Suits: 0 spades, 1 hearts, 2 clubs, 3 diamonds. */
export type Card = number
export const rank = (c: Card) => c % 13 // 0 ace, 12 king
export const suit = (c: Card) => Math.floor(c / 13)
export const isRed = (c: Card) => suit(c) % 2 === 1

export interface Pile {
  down: Card[]
  up: Card[]
}
/** 'w' the waste, 'p0'-'p6' the columns, 'h0'-'h3' the homes. */
export type Place = string
export type Action = { t: 'draw' } | { t: 'move'; from: Place; n: number; to: Place }
export interface State extends TableState {
  deal: number
  stock: Card[] // the last one is on top
  waste: Card[]
  piles: Pile[]
  homes: number[] // cards home, per suit
  last: 'draw' | 'round' | 'home' | 'move' | null
}
export type View = State & TableView

const col = (p: Place) => Number(p[1])

/** The cards a move would lift, or null. */
export function lift(s: State, from: Place, n: number): Card[] | null {
  if (from === 'w') return n === 1 && s.waste.length ? [s.waste.at(-1)!] : null
  if (from[0] === 'h') return n === 1 && s.homes[col(from)] > 0 ? [col(from) * 13 + s.homes[col(from)] - 1] : null
  const { up } = s.piles[col(from)]
  return n >= 1 && n <= up.length ? up.slice(-n) : null
}

export function fits(s: State, cards: Card[], to: Place): boolean {
  const c = cards[0]
  if (to[0] === 'h') return cards.length === 1 && suit(c) === col(to) && s.homes[col(to)] === rank(c)
  const { up } = s.piles[col(to)]
  return up.length ? isRed(up.at(-1)!) !== isRed(c) && rank(up.at(-1)!) === rank(c) + 1 : rank(c) === 12
}

/** Where a tapped card would like to go: home, then onto a column, then an empty one if that uncovers something. */
export function best(s: State, from: Place, n: number): Place | null {
  const cards = lift(s, from, n)
  if (!cards) return null
  const home = `h${suit(cards[0])}`
  if (from[0] !== 'h' && fits(s, cards, home)) return home
  const cols = s.piles.map((_, i) => `p${i}`).filter((p) => p !== from && fits(s, cards, p))
  const onto = cols.find((p) => s.piles[col(p)].up.length)
  if (onto) return onto
  const bare = from[0] === 'p' && !s.piles[col(from)].down.length && n === s.piles[col(from)].up.length
  return bare ? null : (cols[0] ?? null)
}

/** Nothing hidden and nothing left to draw: it can finish itself. */
export function easy(s: State): Action | null {
  if (s.result || s.stock.length || s.waste.length || s.piles.some((p) => p.down.length)) return null
  const from = s.piles.map((_, i) => `p${i}`).filter((p) => s.piles[col(p)].up.length && fits(s, lift(s, p, 1)!, `h${suit(s.piles[col(p)].up.at(-1)!)}`))
  const lowest = from.sort((a, b) => rank(s.piles[col(a)].up.at(-1)!) - rank(s.piles[col(b)].up.at(-1)!))[0]
  return lowest ? { t: 'move', from: lowest, n: 1, to: `h${suit(s.piles[col(lowest)].up.at(-1)!)}` } : null
}

const isPlace = (p: unknown): p is Place => typeof p === 'string' && /^(w|p[0-6]|h[0-3])$/.test(p)

export const rules: Rules<State, Action, View> = {
  seats: 1,
  turnMs: 0,
  strikes: 0,

  newGame(active, starter, rand: Rand = Math.random) {
    const cards = Array.from({ length: 52 }, (_, i) => i)
    for (let i = 51; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1))
      ;[cards[i], cards[j]] = [cards[j], cards[i]]
    }
    const piles = Array.from({ length: 7 }, (_, i) => ({ down: cards.splice(0, i), up: cards.splice(0, 1) }))
    return { active, starter, turn: starter, ply: 0, result: null, deal: Math.floor(rand() * 1e9), stock: cards, waste: [], piles, homes: [0, 0, 0, 0], last: null }
  },

  parse(o) {
    const a = o as Extract<Action, { t: 'move' }> | null
    if (typeof a !== 'object' || !a) return null
    if ((a.t as string) === 'draw') return { t: 'draw' }
    return a.t === 'move' && isPlace(a.from) && isPlace(a.to) && a.to !== 'w' && Number.isInteger(a.n) ? { t: 'move', from: a.from, n: a.n, to: a.to } : null
  },

  legal(s, _, a) {
    if (s.result) return false
    if (a.t === 'draw') return s.stock.length + s.waste.length > 0
    const cards = lift(s, a.from, a.n)
    return !!cards && a.from !== a.to && fits(s, cards, a.to)
  },

  apply(s, _, a) {
    const next: State = { ...s, ply: s.ply + 1, homes: [...s.homes], piles: s.piles.map((p) => ({ ...p })) }
    if (a.t === 'draw') {
      if (s.stock.length) return { ...next, last: 'draw', stock: s.stock.slice(0, -1), waste: [...s.waste, s.stock.at(-1)!] }
      return { ...next, last: 'round', stock: [...s.waste].reverse(), waste: [] }
    }
    const cards = lift(s, a.from, a.n)!
    if (a.from === 'w') next.waste = s.waste.slice(0, -1)
    else if (a.from[0] === 'h') next.homes[col(a.from)]--
    else {
      const p = next.piles[col(a.from)]
      p.up = p.up.slice(0, -a.n)
      if (!p.up.length && p.down.length) (p.up = p.down.slice(-1)), (p.down = p.down.slice(0, -1))
    }
    if (a.to[0] === 'h') next.homes[col(a.to)]++
    else next.piles[col(a.to)].up = [...next.piles[col(a.to)].up, ...cards]
    next.last = a.to[0] === 'h' ? 'home' : 'move'
    return next.homes.every((n) => n === 13) ? { ...next, result: { winner: 0, reason: 'cleared' } } : next
  },

  timeout: (s) => s,
  dropOut: (s) => s,
  view: (s, seat) => ({ ...s, seat }),
}

/** What was kept on this device, if it's a whole pack. */
export function resume(o: unknown): State | null {
  const s = o as State | null
  try {
    if (!s || s.result || s.homes.length !== 4 || s.piles.length !== 7) return null
    const all = [...s.stock, ...s.waste, ...s.piles.flatMap((p) => [...p.down, ...p.up]), ...s.homes.flatMap((n, k) => Array.from({ length: n }, (_, r) => k * 13 + r))]
    return all.length === 52 && new Set(all).size === 52 && all.every((c) => Number.isInteger(c) && c >= 0 && c < 52) ? s : null
  } catch {
    return null
  }
}
