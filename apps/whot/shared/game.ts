// Whot rules (Nigerian style). Pure and shared by the browser, the bot and the server.
// Seats are 0..3. The full GameState holds every hand, so it never leaves the server
// online: players only ever get a View (see viewFor).

export const SHAPES = ['circle', 'triangle', 'cross', 'square', 'star'] as const
export type Shape = (typeof SHAPES)[number]
export type Seat = number // 0..MAX_SEATS-1
export const MAX_SEATS = 4
export const HAND_SIZE = 5
export const WHOT = 20

export interface Card {
  id: number
  shape: Shape | 'whot'
  n: number
}

const NUMBERS: Record<Shape, number[]> = {
  circle: [1, 2, 3, 4, 5, 7, 8, 10, 11, 12, 13, 14],
  triangle: [1, 2, 3, 4, 5, 7, 8, 10, 11, 12, 13, 14],
  cross: [1, 2, 3, 5, 7, 10, 11, 13, 14],
  square: [1, 2, 3, 5, 7, 10, 11, 13, 14],
  star: [1, 2, 3, 4, 5, 7, 8],
}

/** The 54 cards; a card's id is its index here. */
export const DECK: readonly Card[] = [
  ...SHAPES.flatMap((shape) => NUMBERS[shape].map((n) => ({ shape, n }))),
  ...Array.from({ length: 5 }, () => ({ shape: 'whot' as const, n: WHOT })),
].map((c, id) => ({ ...c, id }))

/** Cards with a job. */
export const HOLD_ON = 1
export const PICK_TWO = 2
export const SUSPENSION = 8
export const GENERAL_MARKET = 14
const SPECIAL = new Set([HOLD_ON, PICK_TWO, SUSPENSION, GENERAL_MARKET, WHOT])
/** You can only finish on a plain card. */
export const isCloser = (id: number) => !SPECIAL.has(DECK[id].n)

type DrawWhy = 'choice' | 'penalty' | 'market' | 'timeout' | 'closer' // closer = last card wasn't a plain one

export type Event =
  | { k: 'deal' }
  | { k: 'play'; seat: Seat; card: number; shape?: Shape }
  | { k: 'draw'; seat: Seat; n: number; why: DrawWhy }
  | { k: 'skip'; seat: Seat }
  | { k: 'out'; seat: Seat }

export type EndReason = 'empty' | 'count' | 'draw' | 'forfeit' | 'stopped'

export interface Result {
  winner: Seat | null // null = draw
  reason: EndReason
  totals: number[] // what each seat was left holding, in points
}

/** Everything both the full state and a player's view know. */
interface Common {
  active: boolean[] // seats in this game (false = empty, left, or waiting for the next one)
  pile: number[] // played cards, last = top
  turn: Seat
  starter: Seat
  called: Shape | null // the shape asked for by the Whot card on top
  pick: number // cards `turn` must pick, unless they pass it on with a 2
  ply: number
  events: Event[] // what the last action did, in order
  result: Result | null
}

export interface GameState extends Common {
  hands: number[][]
  market: number[] // last = next card out
}

export interface View extends Common {
  seat: Seat | null // who this view is for
  hand: number[]
  counts: number[]
  marketCount: number
  hands: number[][] | null // everyone's cards, once the game is over
}

export type Action = { t: 'play'; card: number; shape?: Shape } | { t: 'draw' }
export type Rand = () => number

const secure: Rand = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32

export function shuffle<T>(list: readonly T[], rand: Rand = secure): T[] {
  const a = list.slice()
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

export function newGame(active: boolean[], starter: Seat, rand: Rand = secure): GameState {
  const market = shuffle(DECK.map((c) => c.id), rand)
  const seats = Array.from({ length: MAX_SEATS }, (_, i) => !!active[i])
  const hands = seats.map((on) => (on ? market.splice(-HAND_SIZE) : []))
  // the first card up is always a plain one, so nobody starts with a penalty
  const at = market.findLastIndex((id) => isCloser(id))
  const pile = market.splice(at, 1)
  return {
    active: seats, hands, market, pile,
    turn: seats[starter] ? starter : nextSeat(seats, starter),
    starter, called: null, pick: 0, ply: 0, events: [{ k: 'deal' }], result: null,
  }
}

export function nextSeat(active: boolean[], from: Seat): Seat {
  for (let i = 1; i <= MAX_SEATS; i++) if (active[(from + i) % MAX_SEATS]) return (from + i) % MAX_SEATS
  return from
}

type Table = Pick<Common, 'pile' | 'called' | 'pick'>

/** Does this card go on the pile right now? */
export function fits(t: Table, id: number): boolean {
  const c = DECK[id]
  if (t.pick) return c.n === PICK_TWO // only another 2 passes it on
  if (c.shape === 'whot') return true
  if (t.called) return c.shape === t.called
  const top = DECK[t.pile[t.pile.length - 1]]
  return top.shape === 'whot' || c.shape === top.shape || c.n === top.n
}

export const playable = (t: Table, hand: number[]) => hand.filter((id) => fits(t, id))

export function isLegal(s: GameState, a: Action): boolean {
  if (s.result) return false
  if (a.t === 'draw') return true
  if (!s.hands[s.turn].includes(a.card) || !fits(s, a.card)) return false
  return DECK[a.card].shape !== 'whot' || (!!a.shape && SHAPES.includes(a.shape))
}

/** What a card costs you if you're caught holding it. Stars count double. */
export const points = (id: number) => DECK[id].n * (DECK[id].shape === 'star' ? 2 : 1)
export const handPoints = (hand: number[]) => hand.reduce((n, id) => n + points(id), 0)

/** Plays the turn player's action. Returns a new state; illegal actions return the same one. */
export function apply(s: GameState, a: Action, why: 'choice' | 'timeout' = 'choice'): GameState {
  if (!isLegal(s, a)) return s
  const me = s.turn
  const g: GameState = { ...s, hands: s.hands.slice(), market: s.market.slice(), ply: s.ply + 1, events: [] }

  if (a.t === 'draw') {
    draw(g, me, s.pick || 1, s.pick ? 'penalty' : why)
    g.pick = 0
    g.turn = nextSeat(g.active, me)
    return countIfDry(g)
  }

  const card = DECK[a.card]
  g.hands[me] = g.hands[me].filter((id) => id !== a.card)
  g.pile = [...g.pile, a.card]
  g.called = card.shape === 'whot' ? a.shape! : null
  g.events.push(card.shape === 'whot' ? { k: 'play', seat: me, card: a.card, shape: a.shape } : { k: 'play', seat: me, card: a.card })
  const last = !g.hands[me].length
  if (last && isCloser(a.card)) return finish(g, me, 'empty')

  const next = nextSeat(g.active, me)
  g.turn = next
  switch (card.n) {
    case HOLD_ON:
      g.turn = me
      break
    case PICK_TWO:
      g.pick += 2
      break
    case SUSPENSION:
      g.events.push({ k: 'skip', seat: next })
      g.turn = nextSeat(g.active, next)
      break
    case GENERAL_MARKET:
      for (let p = next; p !== me; p = nextSeat(g.active, p)) draw(g, p, 1, 'market')
      g.turn = me
      break
  }
  // the special card still does its job, but its player needs a closer: off to market.
  // Nothing in hand to hold on with, so a 1 or 14 passes the turn as well.
  if (last) {
    draw(g, me, 1, 'closer')
    if (card.n === HOLD_ON || card.n === GENERAL_MARKET) g.turn = next
  }
  return countIfDry(g)
}

/** A player leaves mid-game. Their cards go under the market; the last one in wins. */
export function dropOut(s: GameState, seat: Seat, rand: Rand = secure): GameState {
  if (s.result || !s.active[seat]) return s
  const active = s.active.map((on, i) => on && i !== seat)
  const g: GameState = {
    ...s, active,
    hands: s.hands.map((h, i) => (i === seat ? [] : h)),
    market: [...shuffle(s.hands[seat], rand), ...s.market],
    ply: s.ply + 1,
    events: [{ k: 'out', seat }],
  }
  if (s.turn === seat) {
    g.turn = nextSeat(active, seat)
    g.pick = 0 // the penalty was theirs, not the next player's
  }
  if (active.filter(Boolean).length === 1) return finish(g, active.indexOf(true), 'forfeit')
  return g
}

function draw(g: GameState, seat: Seat, want: number, why: DrawWhy) {
  const n = Math.min(want, g.market.length)
  if (!n) return
  g.hands[seat] = [...g.hands[seat], ...g.market.splice(-n).reverse()]
  g.events.push({ k: 'draw', seat, n, why })
}

/** Everyone agreed to leave it there. */
export const stop = (g: GameState): GameState => finish({ ...g }, null, 'stopped')

/** Market finished: everyone counts their cards and the lowest total wins. */
function countIfDry(g: GameState): GameState {
  if (g.market.length) return g
  const totals = g.hands.map(handPoints)
  const low = Math.min(...totals.filter((_, i) => g.active[i]))
  const best = totals.flatMap((t, i) => (g.active[i] && t === low ? [i] : []))
  return best.length === 1 ? finish(g, best[0], 'count') : finish(g, null, 'draw')
}

function finish(g: GameState, winner: Seat | null, reason: EndReason): GameState {
  g.result = { winner, reason, totals: g.hands.map(handPoints) }
  g.pick = 0
  return g
}

/** What one seat may know. `null` = a spectator. */
export function viewFor(s: GameState, seat: Seat | null): View {
  const { hands, market, ...common } = s
  return {
    ...common,
    seat,
    hand: seat === null ? [] : hands[seat],
    counts: hands.map((h) => h.length),
    marketCount: market.length,
    hands: s.result ? hands : null,
  }
}
