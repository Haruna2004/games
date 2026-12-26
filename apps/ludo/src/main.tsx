import { boot } from '@kit/boot'
import { createSettings } from '@kit/lib/settings'
import { haptic } from '@kit/lib/sound'
import { getPieceSprite } from '@kit/render/buttons'
import { pause } from '@kit/table/bot'
import type { TableDef } from '@kit/table/def'
import { levelInfo } from '@kit/table/Dialogs'
import { tableGame } from '@kit/table/TableGame'
import { HOME, rules, type Action, type State, type View } from '../shared/game'
import { chooseMove, choices } from './bot/choose'
import { Board } from './ui/Board'
import { Help } from './ui/Help'
import { showTime } from './ui/steps'

const settings = createSettings('ludo:settings', { players: { bot: 2, local: 2 } })
const home = (v: View, s: number) => v.pieces[s].filter((at) => at === HOME).length

const def: TableDef<State, Action, View> = {
  id: 'ludo',
  rules,
  settings,
  Board,
  Help,
  pieces: (theme, size, dpr) => [getPieceSprite(0, theme, size, dpr), getPieceSprite(2, theme, size, dpr)],
  levels: levelInfo('Moves any old piece.', 'Mostly sensible.', 'Hunts you down.'),
  bots: ['Bobbin', 'Thimble', 'Button'],
  sizes: true,
  words: { invite: 'Send this to friends. Up to four can play.', create: 'Get a code to share. 2 to 4 players.', forfeit: 'Your pieces come off the board and you lose this game.', share: 'Come play Ludo with me.' },
  async bot(v, level, signal) {
    await pause(showTime(v.events) + 380, signal)
    return chooseMove(v, level)
  },
  fallback: (v) => chooseMove(v, 'medium'),
  auto(v) {
    const only = choices(v)
    return only.length === 1 ? { a: only[0], after: showTime(v.events) + 260 } : null
  },
  // the room throws the dice, but where a piece lands is no secret
  optimistic(v, a) {
    if (a.t !== 'move') return v
    const { seat, ...s } = v
    return rules.view(rules.apply(s, v.turn, a), seat)
  },
  tone: (v, s) => v.corner[s],
  swatch: (v, s, theme) => getPieceSprite(v.corner[s], theme, 24, Math.min(3, window.devicePixelRatio || 1)),
  tag: (v, s) => `${home(v, s)} of 4 home`,
  react(v, { quiet, say, toast, me, nameOf }) {
    for (const e of v.events) {
      if (e.k === 'roll' && v.again) setTimeout(() => say(e.seat, 'Double six!'), showTime([e]))
      if (e.k === 'stuck' && e.seat !== me && e.dice.length > 1) say(e.seat, 'No move')
      if (e.k === 'stuck' && e.seat === me) toast(e.dice.length > 1 ? 'No move this time' : `Nothing can move ${e.dice[0]}`)
      if (e.k === 'out') toast(`${nameOf(e.seat)} left`)
      if (quiet) continue
      if (e.k === 'hit') {
        setTimeout(() => haptic([20, 40, 20]), showTime(v.events))
        say(e.by, 'Back you go!')
      }
      if (e.k === 'home' && !v.result) say(e.seat, 'Home!')
    }
  },
  reason: (v) => (v.result!.reason === 'home' ? 'All four home' : 'Everyone else left'),
}

boot('ludo', tableGame(def), settings.getSettings().mode)
