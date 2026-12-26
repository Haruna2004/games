// The computer players. They get the same View a person would, so they can't peek.
//   easy    plays any card that fits, and sometimes misses one
//   medium  sensible rules of thumb
//   hard    imagines many possible deals of the unseen cards, plays each one out, picks the best move
import {
  DECK, GENERAL_MARKET, HOLD_ON, PICK_TWO, SHAPES, SUSPENSION, apply, isCloser, nextSeat, playable, points, shuffle,
  type Action, type GameState, type Rand, type Shape, type View,
} from '../../shared/game'

export type Level = 'easy' | 'medium' | 'hard'

const THINK_MS = 220
const MAX_ROUNDS = 400

/** The shape we hold most of (what to call with a Whot). */
export function bestShape(hand: number[], rand: Rand): Shape {
  let best: Shape = SHAPES[Math.floor(rand() * SHAPES.length)]
  let most = 0
  for (const s of SHAPES) {
    const n = hand.filter((id) => DECK[id].shape === s).length
    if (n > most) [best, most] = [s, n]
  }
  return best
}

const toAction = (id: number, hand: number[], rand: Rand): Action =>
  DECK[id].shape === 'whot' ? { t: 'play', card: id, shape: bestShape(hand.filter((c) => c !== id), rand) } : { t: 'play', card: id }

/** Rule-of-thumb move: attack when someone is close to finishing, keep Whots for later, shed heavy cards. */
export function policy(v: Pick<View, 'pile' | 'called' | 'pick'>, hand: number[], nextCount: number, rand: Rand): Action {
  const opts = playable(v, hand)
  if (!opts.length) return { t: 'draw' }
  let best = opts[0]
  let top = -Infinity
  for (const id of opts) {
    const c = DECK[id]
    let s = rand() * 2 + points(id) * 0.12
    if (c.shape === 'whot') s -= hand.length <= 2 ? 0 : 6
    else {
      // leave ourselves something to follow with
      for (const o of hand) if (o !== id && (DECK[o].shape === c.shape || DECK[o].n === c.n)) s += 0.6
      const danger = nextCount <= 2 ? 5 : nextCount === 3 ? 2 : 0.5
      if (c.n === PICK_TWO) s += danger
      else if (c.n === SUSPENSION || c.n === GENERAL_MARKET) s += danger * 0.8 + 1
      else if (c.n === HOLD_ON) s += hand.some((o) => o !== id && (DECK[o].shape === c.shape || DECK[o].n === HOLD_ON)) ? 2.5 : -1.5
    }
    // the last card has to be a plain one, so don't get stuck with a special
    if (hand.length <= 3 && !hand.some((o) => o !== id && isCloser(o))) s -= hand.length > 1 ? 4 : 0
    if (s > top) [best, top] = [id, s]
  }
  return toAction(best, hand, rand)
}

/** One deal that agrees with everything this player has seen. */
function imagine(v: View, rand: Rand): GameState {
  const { seat, hand, counts, marketCount: _m, hands: _h, ...common } = v
  const seen = new Set([...hand, ...v.pile])
  const unseen = shuffle(DECK.filter((c) => !seen.has(c.id)).map((c) => c.id), rand)
  const hands = counts.map((n, i) => (i === seat ? hand : unseen.splice(0, n)))
  return { ...common, hands, market: unseen }
}

function playOut(s: GameState, me: number, rand: Rand): number {
  for (let i = 0; i < 300 && !s.result; i++) s = apply(s, policy(s, s.hands[s.turn], s.hands[nextSeat(s.active, s.turn)].length, rand))
  if (!s.result) return 0
  if (s.result.winner === null) return 0.3
  return s.result.winner === me ? 1 : 0
}

function think(v: View, rand: Rand, budgetMs: number): Action {
  const me = v.seat!
  const moves: Action[] = [{ t: 'draw' }]
  let whot = false // the five Whots are the same card
  for (const id of playable(v, v.hand)) {
    if (DECK[id].shape !== 'whot') moves.push({ t: 'play', card: id })
    else if (!whot) {
      whot = true
      for (const shape of SHAPES) moves.push({ t: 'play', card: id, shape })
    }
  }
  if (moves.length === 1) return moves[0]
  const score = moves.map(() => 0)
  const end = performance.now() + budgetMs
  for (let r = 0; r < MAX_ROUNDS && (r < 8 || performance.now() < end); r++) {
    const deal = imagine(v, rand) // same deal for every move: a fairer comparison
    moves.forEach((m, i) => (score[i] += playOut(apply(deal, m), me, rand)))
  }
  return moves[score.indexOf(Math.max(...score))]
}

export function chooseMove(v: View, level: Level, rand: Rand = Math.random, budgetMs = THINK_MS): Action {
  if (v.seat === null) return { t: 'draw' }
  if (level === 'hard') return think(v, rand, budgetMs)
  if (level === 'medium') return policy(v, v.hand, v.counts[nextSeat(v.active, v.seat)], rand)
  const opts = playable(v, v.hand)
  if (!opts.length || rand() < 0.12) return { t: 'draw' }
  return toAction(opts[Math.floor(rand() * opts.length)], v.hand, rand)
}
