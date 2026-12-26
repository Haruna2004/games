import { boot } from '@kit/boot'
import { createSettings } from '@kit/lib/settings'
import { haptic, playSound } from '@kit/lib/sound'
import { workerBot } from '@kit/table/bot'
import type { TableDef } from '@kit/table/def'
import { levelInfo } from '@kit/table/Dialogs'
import { tableGame } from '@kit/table/TableGame'
import { hops, rules, sideOf, type Action, type State, type View } from '../shared/game'
import { manSprite } from './render/men'
import { Board } from './ui/Board'
import { Help } from './ui/Help'

const settings = createSettings('checkers:settings', { players: { bot: 2, local: 2 } })

const def: TableDef<State, Action, View> = {
  id: 'checkers',
  rules,
  settings,
  Board,
  Help,
  pieces: (theme, size, dpr) => [manSprite(1, theme, size, dpr), manSprite(-1, theme, size, dpr)],
  levels: levelInfo('Friendly. Misses things.', 'Sets small traps.', 'Thinks far ahead.'),
  bots: ['Computer'],
  undo: true,
  midTurn: (s) => s.pos.chain !== null,
  words: { invite: 'Send this to a friend. They take the other side.', create: 'Get a code to share. Two players.', forfeit: 'You lose this game.', share: 'Play me at checkers.' },
  bot: workerBot(() => new Worker(new URL('./bot/bot.worker.ts', import.meta.url), { type: 'module' })),
  fallback(v) {
    const [from, to] = hops(v.pos)[0]
    return { t: 'hop', from, to }
  },
  optimistic(v, a) {
    if (a.t !== 'hop') return v
    const { seat, ...s } = v
    return rules.view(rules.apply({ ...s, seen: [] }, v.turn, a), seat)
  },
  tone: (v, s) => (sideOf(v, s) === 1 ? 0 : 1),
  swatch: (v, s, theme) => manSprite(sideOf(v, s), theme, 24),
  tag: (v, s) => (sideOf(v, s) === 1 ? 'Red' : 'Gold'),
  react(v, { quiet, say }) {
    if (quiet || v.path.length < 2) return
    playSound('drop', { rate: v.took === null ? 1.1 : 0.85 })
    if (v.took !== null) haptic(14)
    const hopsMade = v.path.length - 1
    if (v.took !== null && v.pos.chain === null && hopsMade > 1) say(v.pos.side === sideOf(v, 0) ? 1 : 0, hopsMade === 2 ? 'Double!' : `${hopsMade} in one go!`)
  },
  reason(v, nameOf) {
    const { winner, reason } = v.result!
    switch (reason) {
      case 'cleared': return 'Every piece taken'
      case 'blocked': return 'No moves left'
      case 'repetition': return 'Same position three times'
      case 'fifty': return '40 turns each without progress'
      case 'agreed': return 'Draw agreed'
      case 'resign': return `${nameOf(winner === 0 ? 1 : 0)} resigned`
      case 'timeout': return 'Out of time'
      default: return 'Your opponent left'
    }
  },
}

boot('checkers', tableGame(def), settings.getSettings().mode)
