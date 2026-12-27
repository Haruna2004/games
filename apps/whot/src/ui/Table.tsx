// The table: linen with the market and the pile, opponents above, your hand below.
// Every visible card is one absolutely placed element keyed by card id, so a card that goes
// from market to hand to pile simply glides to its next place.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { DECK, MAX_SEATS, fits, type Seat, type View } from '../../shared/game'
import type { Theme } from '@kit/lib/theme'
import { CARD_RATIO, drawAhead, getCardBack, getCardFace, getShape } from '../render/cards'
import { drawPlaces } from '../render/table'
import { PALETTE } from '@kit/render/palette'
import { SHAPE_NAME } from './Dialogs'
import './Table.css'

interface Props {
  view: View | null
  theme: Theme
  /** Your cards in the order you like them. */
  hand: number[]
  faceUp: boolean
  canAct: boolean
  /** Changes with every deal. */
  gameKey: string
  opponents: { seat: Seat; node: ReactNode }[]
  onPlay: (card: number) => void
  onDraw: () => void
  overlay: ReactNode // over the piles
  handOverlay: ReactNode // over your hand
}

interface Spot {
  x: number // centre
  y: number
  w: number
  rot: number
}

interface Rect {
  x: number
  y: number
  w: number
  h: number
}

const MAX_ROW = 8

function geometry(W: number, H: number, opps: number) {
  const wide = W > H * 1.25 && H < 520
  const oppH = opps ? 78 : 0
  let area: Rect
  let hand: Rect
  let anchors: { x: number; y: number }[]
  let cardW: number
  if (wide) {
    // landscape phone: opponents, piles, hand from left to right
    const col = 138
    const hw = Math.min(H * 1.12, (W - col) * 0.5)
    area = { x: col + 8, y: 0, w: hw, h: H }
    const x = area.x + hw + 14
    hand = { x, y: 0, w: W - x, h: H }
    cardW = Math.min(76, hand.w / 4.4, H / 3.1)
    anchors = Array.from({ length: opps }, (_, i) => ({ x: col / 2, y: ((i + 0.5) / opps) * H + 8 }))
  } else {
    cardW = Math.max(56, Math.min(W * 0.205, H * 0.14, 100))
    const handH = cardW * CARD_RATIO * 1.5 + 18
    hand = { x: 0, y: H - handH, w: W, h: handH }
    const free = H - handH - oppH - 10
    const w = Math.min(W, 520)
    area = { x: (W - w) / 2, y: oppH + 4, w, h: free }
    anchors = Array.from({ length: opps }, (_, i) => ({ x: ((i + 0.5) / opps) * W, y: oppH / 2 + 8 }))
  }
  const plaque = 46 // the "what's needed" patch under the piles
  const gap = Math.min(34, area.w * 0.07)
  const pileW = Math.min((area.h - plaque - 26) / CARD_RATIO, (area.w - gap) / 2 - 14, area.w * 0.38, 210)
  const pileH = pileW * CARD_RATIO
  // piles and patch sit together in the middle of the free space
  const cy = area.y + (area.h - plaque) / 2
  const cx = area.x + area.w / 2
  const off = (pileW + gap) / 2
  const market: Spot = { x: cx - off, y: cy, w: pileW, rot: 0 }
  const pile: Spot = { x: cx + off, y: cy, w: pileW, rot: 0 }
  return { wide, area, hand, anchors, cardW, market, pile, plaqueY: cy + pileH / 2 + 12, oppW: wide ? 138 : W / Math.max(1, opps) }
}
type Geometry = ReturnType<typeof geometry>

/** Where each card in your hand sits: a gentle fan, split into rows when it gets crowded. */
function fan(n: number, g: Geometry): Spot[] {
  const { hand, cardW } = g
  const perRow = g.wide ? 6 : MAX_ROW
  const rows = Math.max(1, Math.ceil(n / perRow))
  const ch = cardW * CARD_RATIO
  const step = rows > 1 ? Math.min(ch * 0.5, (hand.h - ch - 16) / (rows - 1)) : 0
  const top = hand.y + (hand.h - ch - step * (rows - 1)) / 2 + 4
  const out: Spot[] = []
  for (let r = 0, left = n; r < rows; r++) {
    const k = Math.ceil(left / (rows - r))
    left -= k
    const gap = Math.min(cardW * 0.86, (hand.w - cardW - 14) / Math.max(1, k - 1))
    for (let i = 0; i < k; i++) {
      const d = i - (k - 1) / 2
      const bend = rows > 1 ? 0.35 : 1
      out.push({ x: hand.x + hand.w / 2 + d * gap, y: top + ch / 2 + step * r + d * d * 1.3 * bend, w: cardW, rot: d * 2.2 * bend })
    }
  }
  return out
}

/** A small, stable untidiness for the pile. */
const wobble = (id: number) => ({ rot: ((id * 47) % 17) - 8, dx: ((id * 31) % 7) - 3, dy: ((id * 13) % 7) - 3 })

export function Table({ view, theme, hand, faceUp, canAct, gameKey, opponents, onPlay, onDraw, overlay, handOverlay }: Props) {
  const root = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  useLayoutEffect(() => {
    const el = root.current!
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight })
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  // once the first cards have settled
  useEffect(() => {
    let stop = () => {}
    const t = setTimeout(() => (stop = drawAhead(theme)), 1200)
    return () => {
      clearTimeout(t)
      stop()
    }
  }, [theme])
  const g = useMemo(() => (size.w > 0 && size.h > 0 ? geometry(size.w, size.h, opponents.length) : null), [size, opponents.length])

  return (
    <div ref={root} className="table">
      {g && <Laid g={g} size={size} {...{ view, theme, hand, faceUp, canAct, gameKey, opponents, onPlay, onDraw, overlay, handOverlay }} />}
    </div>
  )
}

function Laid({ g, size, view, theme, hand, faceUp, canAct, gameKey, opponents, onPlay, onDraw, overlay, handOverlay }: Props & { g: Geometry; size: { w: number; h: number } }) {
  const reduce = useReducedMotion() ?? false
  const spots = fan(hand.length, g)
  const pile = view?.pile.slice(-4) ?? []
  const anchorOf = (seat: Seat) => g.anchors[opponents.findIndex((o) => o.seat === seat)]

  // cards that weren't here a moment ago slide in one after another
  const before = useRef<{ key: string; ids: Set<number> }>({ key: '', ids: new Set() })
  const known = before.current.key === gameKey ? before.current.ids : new Set<number>()
  const fresh = hand.filter((id) => !known.has(id))
  useEffect(() => {
    before.current = { key: gameKey, ids: new Set(hand) }
  })

  // the last card played, if someone across the table played it
  const played = view?.events.find((e) => e.k === 'play')
  const thrower = played && played.seat !== view?.seat ? anchorOf(played.seat) : undefined

  const market = view?.marketCount ?? DECK.length
  const stuck = canAct && !!view && !hand.some((id) => fits(view, id))
  const pick = view?.pick ?? 0

  return (
    <>
      <PlacesCanvas g={g} size={size} theme={theme} />

      {opponents.map((o, i) => (
        <div key={o.seat} className={`opp${!g.wide && i > 0 && i === opponents.length - 1 ? ' is-last' : ''}`} style={{ left: g.anchors[i].x - g.oppW / 2, top: g.anchors[i].y - 26, width: g.oppW }}>
          {o.node}
        </div>
      ))}

      {/* market */}
      <button
        type="button"
        className={`market${stuck ? ' is-calling' : ''}`}
        style={{ left: g.market.x - g.market.w / 2, top: g.market.y - (g.market.w * CARD_RATIO) / 2, width: g.market.w, height: g.market.w * CARD_RATIO }}
        onClick={onDraw}
        disabled={!canAct}
        data-silent
        aria-label={pick && canAct ? `Pick ${pick} from the market` : `Go to market. ${market} cards left`}
      >
        {Array.from({ length: Math.min(4, Math.ceil(market / 10)) }, (_, i) => (
          <img key={i} src={getCardBack(theme)} alt="" style={{ transform: `translate(${-i * 1.6}px, ${-i * 2.2}px)` }} />
        ))}
        {view && <span className="market-count">{market}</span>}
      </button>

      {/* what the next card must be */}
      <div className="need-row" style={{ left: g.area.x, width: g.area.w, top: g.plaqueY }}>
        <AnimatePresence mode="wait" initial={false}>
          {pick ? (
            <Need key={`p${pick}`} reduce={reduce} hot>
              Pick {pick} <small>or play a 2</small>
            </Need>
          ) : view?.called && !view.result ? (
            <Need key={view.called + view.pile.length} reduce={reduce}>
              <img src={getShape(view.called, theme)} width={24} height={24} alt="" /> {SHAPE_NAME[view.called]} <small>needed</small>
            </Need>
          ) : stuck ? (
            <Need key="stuck" reduce={reduce}>
              Go to market
            </Need>
          ) : null}
        </AnimatePresence>
      </div>

      {/* pile, then your hand */}
      {pile.map((id, i) => {
        const w = wobble(id)
        const top = i === pile.length - 1
        return (
          <CardView
            key={`${gameKey}:${id}`}
            id={id}
            theme={theme}
            base={g.cardW}
            spot={{ ...g.pile, x: g.pile.x + (view!.pile[0] === id ? 0 : w.dx), y: g.pile.y + w.dy, rot: w.rot }}
            from={top && thrower ? { ...thrower, w: 30, rot: 0 } : null}
            z={10 + i}
            faceUp
            label={top ? `Top card: ${cardName(id)}` : undefined}
          />
        )
      })}
      {hand.map((id, i) => {
        const on = canAct && faceUp && !!view && fits(view, id)
        return (
          <CardView
            key={`${gameKey}:${id}`}
            id={id}
            theme={theme}
            base={g.cardW}
            spot={on ? { ...spots[i], y: spots[i].y - 9 } : spots[i]}
            from={g.market}
            delay={reduce ? 0 : Math.max(0, fresh.indexOf(id)) * 0.09}
            z={100 + i}
            faceUp={faceUp}
            dim={canAct && faceUp && !on}
            faded={!!view?.result || (!!handOverlay && !faceUp)}
            label={faceUp ? cardName(id) : 'Face-down card'}
            onClick={on ? () => onPlay(id) : undefined}
          />
        )
      })}

      <Flyers key={gameKey} view={view} g={g} theme={theme} anchorOf={anchorOf} reduce={reduce} />

      {overlay && (
        <div className="table-overlay" style={{ left: g.area.x, top: g.area.y, width: g.area.w, height: g.area.h }}>
          {overlay}
        </div>
      )}
      <div className="hand-overlay" style={{ left: g.hand.x, top: g.hand.y, width: g.hand.w, height: g.hand.h }}>
        <AnimatePresence mode="wait">{handOverlay}</AnimatePresence>
      </div>
    </>
  )
}

export const cardName = (id: number) => (DECK[id].shape === 'whot' ? 'Whot 20' : `${SHAPE_NAME[DECK[id].shape as keyof typeof SHAPE_NAME]} ${DECK[id].n}`)

function Need({ children, reduce, hot }: { children: ReactNode; reduce: boolean; hot?: boolean }) {
  return (
    <motion.span
      className={`need${hot ? ' is-hot' : ''}`}
      role="status"
      initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.7, rotate: -4 }}
      animate={{ opacity: 1, scale: 1, rotate: -1 }}
      exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.1 } }}
      transition={{ type: 'spring', stiffness: 480, damping: 24 }}
    >
      {children}
    </motion.span>
  )
}

interface CardProps {
  id: number
  theme: Theme
  base: number // css width the element is laid out at; scale does the rest
  spot: Spot
  from: Spot | null // where it slides in from, face down
  delay?: number
  z: number
  faceUp: boolean
  dim?: boolean
  faded?: boolean
  label?: string
  onClick?: () => void
}

function CardView({ id, theme, base, spot, from, delay = 0, z, faceUp, dim, faded, label, onClick }: CardProps) {
  const reduce = useReducedMotion() ?? false
  const h = base * CARD_RATIO
  const pose = (s: Spot) => ({ x: s.x - base / 2, y: s.y - h / 2, rotate: s.rot, scale: s.w / base })
  // the wait only applies to the slide in, not to later moves
  const [wait, setWait] = useState(delay)
  useEffect(() => {
    if (!wait) return
    const t = setTimeout(() => setWait(0), wait * 1000 + 50)
    return () => clearTimeout(t)
  }, [wait])
  // once it lies face up, the hidden back is dropped: half the pictures to keep moving
  const [turned, setTurned] = useState(faceUp && (!from || reduce))
  if (turned && !faceUp) setTurned(false)
  const spring = reduce ? { duration: 0 } : { type: 'spring' as const, stiffness: 300, damping: 30, mass: 0.8, delay: wait }
  return (
    <motion.button
      type="button"
      className={`card${onClick ? ' is-live' : ''}${dim ? ' is-dim' : ''}`}
      style={{ width: base, height: h, zIndex: z }}
      initial={from && !reduce ? pose(from) : false}
      animate={{ ...pose(spot), opacity: faded ? 0.35 : 1 }}
      transition={spring}
      whileTap={onClick && !reduce ? { y: pose(spot).y - 8 } : undefined}
      onClick={onClick}
      disabled={!onClick}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      data-silent
    >
      <motion.span className="card-turn" initial={from && !reduce ? { rotateY: 180 } : false} animate={{ rotateY: faceUp ? 0 : 180 }} transition={reduce ? { duration: 0 } : { duration: 0.32, delay: wait + 0.04, ease: 'easeInOut' }} onAnimationComplete={() => setTurned(faceUp)}>
        {/* a face-down card carries no picture of its front */}
        {faceUp && <img className="card-side" src={getCardFace(id, theme)} alt="" draggable={false} />}
        {!turned && <img className="card-side is-back" src={getCardBack(theme)} alt="" draggable={false} />}
      </motion.span>
    </motion.button>
  )
}

interface Flyer {
  id: string
  to: { x: number; y: number }
  delay: number
}

/** Face-down cards flying from the market to the other players. */
function Flyers({ view, g, theme, anchorOf, reduce }: { view: View | null; g: Geometry; theme: Theme; anchorOf: (s: Seat) => { x: number; y: number } | undefined; reduce: boolean }) {
  const [list, setList] = useState<Flyer[]>([])
  const seen = useRef(-1)
  useEffect(() => {
    if (!view || reduce || seen.current === view.ply) return
    seen.current = view.ply
    const next: Flyer[] = []
    const send = (seat: Seat, n: number, lag = 0) => {
      const to = anchorOf(seat)
      if (to) for (let i = 0; i < Math.min(n, 6); i++) next.push({ id: `${view.ply}-${seat}-${i}`, to, delay: lag + i * 0.09 })
    }
    for (const e of view.events) {
      if (e.k === 'draw') send(e.seat, e.n)
      else if (e.k === 'deal') for (let s = 0; s < MAX_SEATS; s++) send(s, view.counts[s], 0.04)
    }
    if (next.length) setList((l) => [...l, ...next])
  }, [view, reduce, anchorOf])
  const h = g.cardW * CARD_RATIO
  const k = g.market.w / g.cardW
  return list.map((f) => (
    <motion.img
      key={f.id}
      className="flyer"
      src={getCardBack(theme)}
      alt=""
      style={{ width: g.cardW, height: h }}
      initial={{ x: g.market.x - g.cardW / 2, y: g.market.y - h / 2, scale: k, rotate: 0, opacity: 0 }}
      animate={{ x: f.to.x - g.cardW / 2, y: f.to.y - h / 2, scale: 0.3, rotate: 200, opacity: [0, 1, 1, 0] }}
      transition={{ duration: 0.5, delay: f.delay, ease: 'easeInOut' }}
      onAnimationComplete={() => setList((l) => l.filter((o) => o.id !== f.id))}
    />
  ))
}

function PlacesCanvas({ g, size, theme }: { g: Geometry; size: { w: number; h: number }; theme: Theme }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const el = ref.current!
    const dpr = Math.min(3, window.devicePixelRatio || 1)
    el.width = Math.round(size.w * dpr)
    el.height = Math.round(size.h * dpr)
    const ctx = el.getContext('2d')
    if (!ctx) return
    ctx.scale(dpr, dpr)
    const box = (s: Spot) => ({ x: s.x - s.w / 2, y: s.y - (s.w * CARD_RATIO) / 2, w: s.w, h: s.w * CARD_RATIO })
    drawPlaces(ctx, [box(g.market), box(g.pile)], PALETTE[theme])
  }, [g, size, theme])
  return <canvas ref={ref} className="table-canvas" style={{ width: size.w, height: size.h }} aria-hidden />
}
