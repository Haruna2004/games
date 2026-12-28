import { boot } from '@kit/boot'
import { createSettings } from '@kit/lib/settings'
import { haptic, playSound } from '@kit/lib/sound'
import { getPieceSprite } from '@kit/render/buttons'
import { workerBot } from '@kit/table/bot'
import type { TableDef } from '@kit/table/def'
import { levelInfo } from '@kit/table/Dialogs'
import { tableGame } from '@kit/table/TableGame'
import { rules, score, type Action, type State, type View } from '../shared/game'
import { Board } from './ui/Board'
import { Help } from './ui/Help'

const settings = createSettings('dots:settings', { players: { bot: 2, local: 2 } })
const think = workerBot<View, Action>(() => new Worker(new URL('./bot/bot.worker.ts', import.meta.url), { type: 'module' }))

const def: TableDef<State, Action, View> = {
  id: 'dots',
  rules,
  settings,
  Board,
  Help,
  pieces: (theme, size, dpr) => [getPieceSprite(0, theme, size, dpr), getPieceSprite(1, theme, size, dpr)],
  levels: levelInfo('Gives boxes away.', 'Never misses a box.', 'Counts the long chains.'),
  bots: ['Bobbin', 'Thimble', 'Button'],
  sizes: true,
  undo: true,
  midTurn: (s) => s.won.length > 0, // still the same turn
  words: { invite: 'Send this to friends. Up to four can play.', create: 'Get a code to share. 2 to 4 players.', forfeit: 'You lose this game.', share: 'Come play Dots and Boxes with me.' },
  bot: (v, level, signal) => think(v, level, signal, v.won.length ? 420 : 700),
  fallback: (v) => ({ t: 'line', i: v.lines.indexOf(null) }),
  optimistic(v, a) {
    const { seat, ...s } = v
    return rules.view(rules.apply(s, v.turn, a), seat)
  },
  tone: (_, s) => s,
  swatch: (_, s, theme) => getPieceSprite(s, theme, 24, Math.min(3, window.devicePixelRatio || 1)),
  tag: (v, s) => `${score(v, s)} ${score(v, s) === 1 ? 'box' : 'boxes'}`,
  react(v, { quiet, say, me }) {
    if (quiet || v.last === null) return
    playSound(v.won.length ? 'drop' : 'snip', { rate: v.won.length === 2 ? 1.2 : 1, volume: v.won.length ? 1 : 0.6 })
    if (v.won.length) haptic(v.won.length * 12)
    const seat = v.boxes[v.won[0]]
    if (v.won.length === 2 && seat !== me && seat !== null) say(seat, 'Two at once!')
  },
  reason: (v) => (v.result!.reason === 'count' || v.result!.reason === 'draw' ? 'Every box is closed' : 'Everyone else left'),
  totals: (v) => v.active.flatMap((on, seat) => (on || score(v, seat) ? [{ seat, n: score(v, seat) }] : [])).sort((a, b) => b.n - a.n),
}

boot('dots', tableGame(def), settings.getSettings().mode)
