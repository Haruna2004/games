import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { useFont } from '@kit/lib/fonts'
import { haptic, playSound } from '@kit/lib/sound'
import type { Theme } from '@kit/lib/theme'
import type { BoardProps } from '@kit/table/def'
import { TableLayout, type Size } from '@kit/table/TableLayout'
import { best, easy, fits, lift, rank, suit, type Action, type Card, type Place, type View } from '../../shared/game'
import { CARD_RATIO, RANKS, SUITS, cardSprite } from '../render/cards'
import './Board.css'

type Props = BoardProps<Action, View>

export function Board(p: Props) {
  return (
    <TableLayout opponents={p.opponents} over={p.over || p.cover}>
      {(size) => <Cards key={p.gameKey} {...p} size={size} />}
    </TableLayout>
  )
}

const DOWN = 0.13 // how much of a covered card shows, as a share of its height
const UP = 0.31

interface Spot {
  card: Card
  x: number
  y: number
  z: number
  up: boolean
  from: Place | null // null: can't be lifted
  n: number
  flat?: boolean // deep in a stack: no shadow of its own
}

function Cards({ view, theme, canAct, act, size }: Props & { size: Size }) {
  const font = useFont()
  const gap = size.w > 480 ? 9 : 4
  const w = Math.floor(Math.min((size.w - 6 * gap) / 7, (size.h - gap * 2) / (CARD_RATIO * 3.6), 92))
  const h = Math.round(w * CARD_RATIO)
  const wide = w * 7 + gap * 6
  const top = h + gap * 2.5
  const x = (c: number) => c * (w + gap)
  // the longest column decides nothing for the others: each squeezes by itself
  const steps = view.piles.map((p) => {
    const need = p.down.length * DOWN + Math.max(0, p.up.length - 1) * UP
    return Math.min(1, (size.h - top - h) / (need * h || 1))
  })

  const spots = useMemo(() => {
    const out: Spot[] = []
    view.stock.forEach((card, i) => out.push({ card, x: x(6), y: 0, z: i, up: false, from: null, n: 0, flat: i > 1 }))
    view.waste.forEach((card, i) => {
      const back = Math.min(2, view.waste.length - 1 - i) // the last three fan out
      out.push({ card, x: x(5) - back * w * 0.3, y: 0, z: i, up: true, from: i === view.waste.length - 1 ? 'w' : null, n: 1, flat: back === 2 })
    })
    view.homes.forEach((n, s) => {
      for (let r = Math.max(0, n - 2); r < n; r++) out.push({ card: s * 13 + r, x: x(s), y: 0, z: r, up: true, from: r === n - 1 ? `h${s}` : null, n: 1 })
    })
    view.piles.forEach((p, c) => {
      p.down.forEach((card, i) => out.push({ card, x: x(c), y: top + i * DOWN * h * steps[c], z: i, up: false, from: null, n: 0 }))
      const at = top + p.down.length * DOWN * h * steps[c]
      p.up.forEach((card, i) => out.push({ card, x: x(c), y: at + i * UP * h * steps[c], z: p.down.length + i, up: true, from: `p${c}`, n: p.up.length - i }))
    })
    return out.sort((a, b) => a.card - b.card) // a card keeps its element, so it slides
  }, [view, w, h, size.h])

  const [drag, setDrag] = useState<{ from: Place; n: number; cards: Card[]; dx: number; dy: number } | null>(null)
  const [no, setNo] = useState<Card | null>(null)
  const live = useRef({ view, spots, canAct, act })
  live.current = { view, spots, canAct, act }
  const stop = useRef<(() => void) | null>(null)
  useEffect(() => () => stop.current?.(), [])

  const grab = (e: React.PointerEvent, spot: Spot) => {
    if (!live.current.canAct || !spot.from || e.button > 0 || stop.current) return
    const { from, n } = spot
    const cards = lift(live.current.view, from, n)!
    const [sx, sy, id] = [e.clientX, e.clientY, e.pointerId]
    let moved = false
    const move = (m: PointerEvent) => {
      if (m.pointerId !== id) return
      const [dx, dy] = [m.clientX - sx, m.clientY - sy]
      if (!moved && Math.hypot(dx, dy) < 7) return
      if (!moved) playSound('tick', { volume: 0.5 })
      moved = true
      setDrag({ from, n, cards, dx, dy })
    }
    const done = (m: PointerEvent) => {
      if (m.pointerId !== id) return
      stop.current?.()
      setDrag(null)
      const { view: v, canAct: can, act: go } = live.current
      if (!can || m.type === 'pointercancel') return
      const refuse = () => {
        setNo(cards[0])
        setTimeout(() => setNo(null), 320)
        haptic(6)
      }
      if (!moved) {
        const to = best(v, from, n)
        return to ? go({ t: 'move', from, n, to }) : refuse()
      }
      // dropped: the nearest column it overlaps that will have it
      const [cx, cy] = [spot.x + m.clientX - sx, spot.y + m.clientY - sy]
      const near = (px: number) => Math.abs(px - cx) < w * 0.95
      const all: [Place, number][] = [
        ...(cy < top - h * 0.3 ? v.homes.map((_, s) => [`h${s}`, x(s)] as [Place, number]) : []),
        ...(cy > h * 0.35 ? v.piles.map((_, c) => [`p${c}`, x(c)] as [Place, number]) : []),
      ]
      const to = all.filter(([p, px]) => p !== from && near(px) && fits(v, cards, p)).sort((a, b) => Math.abs(a[1] - cx) - Math.abs(b[1] - cx))[0]
      // anywhere along the homes will do
      const home = `h${suit(cards[0])}`
      if (to) go({ t: 'move', from, n, to: to[0] })
      else if (cy < top - h * 0.5 && cx < x(3) + w && from !== home && fits(v, cards, home)) go({ t: 'move', from, n, to: home })
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', done)
    window.addEventListener('pointercancel', done)
    stop.current = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', done)
      window.removeEventListener('pointercancel', done)
      stop.current = null
    }
  }

  const draw = () => canAct && act({ t: 'draw' })
  const tall = top + h * 3
  if (!font) return null
  return (
    <div className="soli" style={{ width: wide, height: Math.max(tall, size.h) }}>
      {[0, 1, 2, 3].map((s) => (
        <img key={s} className="soli-spot" src={cardSprite(`s${s}`, theme, w)} style={{ left: x(s), top: 0, width: w, height: h }} alt="" draggable={false} />
      ))}
      {view.piles.map((_, c) => (
        <img key={c} className="soli-spot" src={cardSprite('s-1', theme, w)} style={{ left: x(c), top, width: w, height: h }} alt="" draggable={false} />
      ))}
      {spots.map((s) => {
        const held = drag?.cards.includes(s.card)
        return (
          <PlayingCard
            key={s.card}
            spot={s}
            theme={theme}
            w={w}
            h={h}
            dx={held ? drag!.dx : 0}
            dy={held ? drag!.dy : 0}
            held={!!held}
            no={no === s.card}
            onGrab={(e) => grab(e, live.current.spots.find((q) => q.card === s.card)!)}
            onKey={() => {
              const now = live.current
              const to = s.from && best(now.view, s.from, s.n)
              if (to && now.canAct) now.act({ t: 'move', from: s.from!, n: s.n, to })
            }}
          />
        )
      })}
      <button type="button" className="soli-stock" data-silent style={{ left: x(6), width: w, height: h }} disabled={!canAct || (!view.stock.length && !view.waste.length)} onClick={draw} aria-label={view.stock.length ? `Turn a card, ${view.stock.length} left` : 'Go round again'}>
        {!view.stock.length && <img src={cardSprite('s-2', theme, w)} width={w} height={h} alt="" draggable={false} />}
        {view.stock.length > 0 && <span className="soli-left">{view.stock.length}</span>}
      </button>
      {easy(view) && <span className="sr-only">Finishing</span>}
    </div>
  )
}

interface CardProps {
  spot: Spot
  theme: Theme
  w: number
  h: number
  dx: number
  dy: number
  held: boolean
  no: boolean
  onGrab: (e: React.PointerEvent) => void
  onKey: () => void
}
const PlayingCard = memo(
  function PlayingCard({ spot: s, theme, w, h, dx, dy, held, no, onGrab, onKey }: CardProps) {
    return (
      <div
        className={`soli-card${held ? ' is-held' : ''}${s.from ? ' is-live' : ''}${no ? ' is-no' : ''}${s.flat ? ' is-flat' : ''}`}
        style={{ width: w, height: h, transform: `translate(${s.x + dx}px, ${s.y + dy}px)`, zIndex: (held ? 200 : 1) + s.z }}
        onPointerDown={s.from ? onGrab : undefined}
        data-card={s.up ? s.card : undefined}
        data-from={s.from ?? undefined}
        role={s.from ? 'button' : 'img'}
        tabIndex={s.from ? 0 : undefined}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onKey())}
        aria-label={s.up ? `${RANKS[rank(s.card)]} of ${SUITS[suit(s.card)]}` : 'Face down'}
      >
        <img src={cardSprite(s.up ? s.card : 'back', theme, w)} width={w} height={h} alt="" draggable={false} />
      </div>
    )
  },
  (a, b) => a.theme === b.theme && a.w === b.w && a.h === b.h && a.dx === b.dx && a.dy === b.dy && a.held === b.held && a.no === b.no && a.spot.x === b.spot.x && a.spot.y === b.spot.y && a.spot.z === b.spot.z && a.spot.up === b.spot.up && a.spot.from === b.spot.from && a.spot.n === b.spot.n && a.spot.flat === b.spot.flat,
)
