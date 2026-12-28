import { boot } from '@kit/boot'
import { createSettings } from '@kit/lib/settings'
import { haptic, playSound } from '@kit/lib/sound'
import { getPieceSprite } from '@kit/render/buttons'
import type { TableDef } from '@kit/table/def'
import { tableGame } from '@kit/table/TableGame'
import { rules, type Action, type State, type View } from '../shared/game'
import { Board } from './ui/Board'
import { Help } from './ui/Help'

let last = { ply: 0, found: 0, phase: '' as State['phase'] | '' }

const def: TableDef<State, Action, View> = {
  id: 'chalk',
  rules,
  settings: createSettings('chalk:settings', { players: { bot: 1, local: 1 } }),
  Board,
  Help,
  pieces: (theme, size, dpr) => [getPieceSprite(2, theme, size, dpr), getPieceSprite(1, theme, size, dpr)],
  friendsOnly: true,
  modes: { online: { label: 'Online', blurb: 'Three to eight friends, a phone each.' } },
  words: { invite: 'Send this to friends. It takes three to eight.', create: 'One draws, the rest guess. Three to eight friends, a phone each.', forfeit: 'The others can play on without you.', share: 'Come draw and guess with us.' },
  status(v, me, nameOf) {
    if (v.phase === 'show') return `It was ${v.word}`
    if (v.phase === 'pick') return v.turn === me ? 'Your turn to draw' : `${nameOf(v.turn)} draws next`
    return v.turn === me ? `Draw: ${v.word}` : me !== null && v.found.includes(me) ? 'You got it!' : `${nameOf(v.turn)} is drawing`
  },
  tone: (_, s) => s % 4,
  tag: (v, s) => `${v.points[s]}${v.phase === 'show' ? ' points' : v.turn === s ? ' · draws' : v.found.includes(s) ? ' · got it' : v.points[s] === 1 ? ' point' : ' points'}`,
  react(v, { me, say, toast }) {
    const fresh = v.ply > last.ply && v.phase === last.phase ? v.said.slice(-Math.min(v.said.length, v.ply - last.ply)) : []
    for (const { seat, word } of fresh) if (seat !== me) say(seat, word ?? 'Got it!')
    if (v.close && v.close.seat === me) toast(`${v.close.word} is close!`)
    if (v.found.length > last.found) {
      playSound(v.found.at(-1) === me ? 'win' : 'drop', { volume: 0.6 })
      haptic([12, 40, 12])
    } else if (v.phase !== last.phase) playSound(v.phase === 'show' ? 'undo' : 'snip', { volume: 0.6 })
    last = { ply: v.ply, found: v.found.length, phase: v.phase }
  },
  reason: (v) => (v.result!.reason === 'forfeit' ? 'Everyone else left' : 'Most points'),
  totals: (v) => v.active.flatMap((on, seat) => (on || v.points[seat] ? [{ seat, n: v.points[seat] }] : [])).sort((a, b) => b.n - a.n),
}

boot('chalk', tableGame(def), 'online')
