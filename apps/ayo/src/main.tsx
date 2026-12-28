import { boot } from '@kit/boot'
import { createSettings } from '@kit/lib/settings'
import { getPieceSprite } from '@kit/render/buttons'
import { workerBot } from '@kit/table/bot'
import type { TableDef } from '@kit/table/def'
import { levelInfo } from '@kit/table/Dialogs'
import { tableGame } from '@kit/table/TableGame'
import { movesOf, rules, type Action, type State, type View } from '../shared/game'
import { Board } from './ui/Board'
import { Help } from './ui/Help'
import { showTime } from './ui/steps'

const settings = createSettings('ayo:settings', { players: { bot: 2, local: 2 } })
const think = workerBot<View, Action>(() => new Worker(new URL('./bot/bot.worker.ts', import.meta.url), { type: 'module' }))

const def: TableDef<State, Action, View> = {
  id: 'ayo',
  rules,
  settings,
  Board,
  Help,
  pieces: (theme, size, dpr) => [getPieceSprite(0, theme, size, dpr), getPieceSprite(1, theme, size, dpr)],
  levels: levelInfo('Friendly. Misses things.', 'Counts a few moves ahead.', 'Thinks far ahead.'),
  bots: ['Computer'],
  undo: true,
  words: { invite: 'Send this to a friend. They take the other side.', create: 'Get a code to share. Two players.', forfeit: 'You lose this game.', share: 'Play me at Ayo.' },
  bot: (v, level, signal) => think(v, level, signal, showTime(v.last) + 550), // after your seeds have landed
  fallback: (v) => ({ t: 'sow', i: movesOf(v.pits, v.turn)[0] }),
  optimistic(v, a) {
    const { seat, ...s } = v
    return rules.view(rules.apply(s, v.turn, a), seat)
  },
  tone: (_, s) => s,
  tag: (v, s) => `${v.stores[s]} won`,
  react(v, { say, me }) {
    const m = v.last
    if (!m?.took.length || m.seat === me) return
    const n = m.took.reduce((t, i) => t + v.before[i] + m.sown.filter((k) => k === i).length, 0)
    if (n > 3) setTimeout(() => say(m.seat, `Took ${n}!`), showTime(m) - 300)
  },
  reason(v) {
    switch (v.result!.reason) {
      case 'count': return 'First to 25 seeds'
      case 'blocked': return 'No seeds left to sow'
      case 'fifty': return 'Nobody took anything for 40 turns each'
      case 'draw': return '24 seeds each'
      case 'timeout': return 'Out of time'
      default: return 'Your opponent left'
    }
  },
  totals: (v) => [0, 1].map((seat) => ({ seat, n: v.stores[seat] })).sort((a, b) => b.n - a.n),
}

boot('ayo', tableGame(def), settings.getSettings().mode)
