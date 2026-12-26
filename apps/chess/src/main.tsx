import { boot } from '@kit/boot'
import { createSettings } from '@kit/lib/settings'
import { haptic, playSound } from '@kit/lib/sound'
import { workerBot } from '@kit/table/bot'
import type { TableDef } from '@kit/table/def'
import { levelInfo } from '@kit/table/Dialogs'
import { tableGame } from '@kit/table/TableGame'
import { legalMoves } from '../shared/engine'
import { checked, rules, sideOf, type Action, type State, type View } from '../shared/game'
import { manSprite } from './render/men'
import { Board } from './ui/Board'
import { Help } from './ui/Help'

const settings = createSettings('chess:settings', { players: { bot: 2, local: 2 } })

const def: TableDef<State, Action, View> = {
  id: 'chess',
  rules,
  settings,
  Board,
  Help,
  pieces: (theme, size, dpr) => [manSprite(6, theme, size, dpr), manSprite(-6, theme, size, dpr)],
  levels: levelInfo('Friendly. Drops the odd piece.', 'Sees your next trick.', 'Thinks ahead. Punishes.'),
  bots: ['Computer'],
  undo: true,
  words: { invite: 'Send this to a friend. They take the other side.', create: 'Get a code to share. Two players.', forfeit: 'You lose this game.', share: 'Play me at chess.' },
  bot: workerBot(() => new Worker(new URL('./bot/bot.worker.ts', import.meta.url), { type: 'module' })),
  fallback: (v) => ({ t: 'move', m: legalMoves(v.pos)[0] }),
  optimistic: (v, a) => {
    if (a.t !== 'move') return v
    const { seat, ...s } = v
    return rules.view(rules.apply({ ...s, seen: [] }, v.turn, a), seat)
  },
  tone: (v, s) => (sideOf(v, s) === 1 ? 1 : 3),
  swatch: (v, s, theme) => manSprite(6 * sideOf(v, s), theme, 24),
  tag: (v, s) => (sideOf(v, s) === 1 ? 'White' : 'Black'),
  react(v, { quiet, toast }) {
    if (quiet || v.last === null) return
    playSound('drop', { rate: v.took ? 0.85 : 1.1 })
    if (v.took) haptic(14)
    if (!v.result && checked(v.pos)) toast('Check!')
  },
  reason(v, nameOf) {
    const { winner, reason } = v.result!
    switch (reason) {
      case 'mate': return 'Checkmate'
      case 'stalemate': return 'Stalemate: no moves left'
      case 'repetition': return 'Same position three times'
      case 'material': return 'Not enough pieces left to win'
      case 'fifty': return '50 moves without a capture or pawn move'
      case 'agreed': return 'Draw agreed'
      case 'resign': return `${nameOf(winner === 0 ? 1 : 0)} resigned`
      case 'timeout': return 'Out of time'
      default: return 'Your opponent left'
    }
  },
}

boot('chess', tableGame(def), settings.getSettings().mode)
