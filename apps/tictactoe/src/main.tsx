import { boot } from '@kit/boot'
import { createSettings } from '@kit/lib/settings'
import { playSound } from '@kit/lib/sound'
import { pause } from '@kit/table/bot'
import type { TableDef } from '@kit/table/def'
import { levelInfo } from '@kit/table/Dialogs'
import { tableGame } from '@kit/table/TableGame'
import { isX, rules, type Action, type State, type View } from '../shared/game'
import { chooseMove } from './bot/choose'
import { TONE, markSprite } from './render/art'
import { Board } from './ui/Board'
import { Help } from './ui/Help'

const settings = createSettings('tictactoe:settings', { players: { bot: 2, local: 2 } })
const markOf = (v: View, s: number) => (isX(v, s) ? 'x' : 'o')

const def: TableDef<State, Action, View> = {
  id: 'tictactoe',
  rules,
  settings,
  Board,
  Help,
  pieces: (theme, size, dpr) => [markSprite('x', theme, size, dpr), markSprite('o', theme, size, dpr)],
  levels: levelInfo('Plays anywhere.', 'Blocks you, mostly.', 'Never loses.'),
  bots: ['Computer'],
  undo: true,
  words: { invite: 'Send this to a friend.', create: 'Get a code to share. Two players.', forfeit: 'You lose this game.', share: 'Play me at tic-tac-toe.' },
  async bot(v, level, signal) {
    await pause(520, signal)
    return chooseMove(v, level)
  },
  fallback: (v) => chooseMove(v, 'medium'),
  optimistic(v, a) {
    const { seat, ...s } = v
    return rules.view(rules.apply(s, v.turn, a), seat)
  },
  tone: (v, s) => TONE[markOf(v, s)],
  swatch: (v, s, theme) => markSprite(markOf(v, s), theme, 24),
  tag: (v, s) => `Plays ${markOf(v, s).toUpperCase()}`,
  react(v, { quiet }) {
    if (!quiet && v.last !== null) playSound('drop', { rate: 1.1 })
  },
  reason(v) {
    const { reason } = v.result!
    return reason === 'three' ? 'Three in a row' : reason === 'draw' ? 'Nobody got three' : reason === 'timeout' ? 'Out of time' : 'Your opponent left'
  },
}

boot('tictactoe', tableGame(def), settings.getSettings().mode)
