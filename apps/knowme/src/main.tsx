import { boot } from '@kit/boot'
import { createSettings } from '@kit/lib/settings'
import { haptic, playSound } from '@kit/lib/sound'
import { getPieceSprite } from '@kit/render/buttons'
import type { TableDef } from '@kit/table/def'
import { tableGame } from '@kit/table/TableGame'
import { ROUNDS, knew, rules, score, type Action, type State, type View } from '../shared/game'
import { Board } from './ui/Board'
import { Help } from './ui/Help'

const settings = createSettings('knowme:settings', { players: { bot: 2, local: 2 } })
let heard = 0

const def: TableDef<State, Action, View> = {
  id: 'knowme',
  rules,
  settings,
  Board,
  Help,
  pieces: (theme, size, dpr) => [getPieceSprite(0, theme, size, dpr), getPieceSprite(1, theme, size, dpr)],
  friendsOnly: true,
  modes: { local: { label: 'Pass & play', blurb: 'One phone, passed between you.' }, online: { label: 'Online', blurb: 'Send a friend the link.' } },
  secret: true,
  words: { invite: 'Send this to someone who thinks they know you.', create: 'Get a code to share. Two players.', forfeit: 'You lose this game.', share: 'Do you know me? Let\'s find out.' },
  tone: (_, s) => s,
  tag: (v, s) => `${score(v.log, s)} right`,
  react(v, { me, toast, nameOf }) {
    const r = v.log.at(-1)
    if (r && v.log.length !== heard) {
      playSound(knew(r) ? 'win' : 'undo', { volume: 0.6 })
      haptic(knew(r) ? [14, 40, 14] : 20)
    } else if (v.phase === 'answer' && v.about !== me && me !== null) toast(`${nameOf(v.about)} swapped the question`)
    heard = v.log.length
  },
  reason(v) {
    const { reason } = v.result!
    if (reason === 'timeout') return 'Out of time'
    if (reason === 'forfeit') return 'The other one left'
    return `${v.log.filter(knew).length} of ${ROUNDS} right between you`
  },
  totals: (v) => [0, 1].map((seat) => ({ seat, n: score(v.log, seat) })).sort((a, b) => b.n - a.n),
}

boot('knowme', tableGame(def), settings.getSettings().mode)
