import { boot } from '@kit/boot'
import { createSettings } from '@kit/lib/settings'
import { haptic, playSound } from '@kit/lib/sound'
import { getPieceSprite } from '@kit/render/buttons'
import { pause } from '@kit/table/bot'
import type { TableDef, TableExtra } from '@kit/table/def'
import { levelInfo } from '@kit/table/Dialogs'
import { tableGame } from '@kit/table/TableGame'
import { rules, score, type Action, type State, type View } from '../shared/game'
import { makeRecall } from './bot/recall'
import { cardSprite } from './render/art'
import { Board } from './ui/Board'
import { Help } from './ui/Help'

const settings = createSettings<TableExtra>('memory:settings', { players: { bot: 1, local: 2 }, best: 0 })
// each computer has a memory of its own
const heads = [0, 1, 2, 3].map(() => makeRecall())
const pairs = (n: number) => `${n} ${n === 1 ? 'pair' : 'pairs'}`

const def: TableDef<State, Action, View> = {
  id: 'memory',
  rules,
  settings,
  Board,
  Help,
  pieces: (theme, size, dpr) => [cardSprite(0, theme, size, dpr), cardSprite(1, theme, size, dpr)],
  levels: levelInfo('Forgets most of it.', 'Remembers a fair bit.', 'Hardly forgets a thing.'),
  bots: ['Bobbin', 'Thimble', 'Button'],
  sizes: true,
  alone: 'Find the pairs',
  words: { invite: 'Send this to friends. Up to four can play.', create: 'Get a code to share. 2 to 4 players.', forfeit: 'You lose this game.', share: 'Come play Memory Match with me.' },
  async bot(v, level, signal) {
    heads[v.turn].watch(v, level)
    // long enough for everyone to see the last two
    await pause(v.open.length === 2 ? 1500 : v.got.length ? 1100 : 850, signal)
    return heads[v.turn].choose(v, level)
  },
  fallback: (v) => ({ t: 'flip', i: v.owner.findIndex((o, i) => o === null && !(v.open.length === 1 && v.open[0] === i)) }),
  tone: (_, s) => s,
  swatch: (_, s, theme) => getPieceSprite(s, theme, 24, Math.min(3, window.devicePixelRatio || 1)),
  tag: (v, s) => (v.active.filter(Boolean).length === 1 && !v.result ? `${pairs(score(v, s))}, ${v.tries} ${v.tries === 1 ? 'try' : 'tries'}` : pairs(score(v, s))),
  react(v) {
    for (const head of heads) head.watch(v, settings.getSettings().level)
    if (v.got.length) {
      setTimeout(() => (playSound('drop', { rate: 1.15 }), haptic([12, 40, 12])), 260)
    } else if (v.open.length) playSound('tap', { rate: v.open.length === 2 ? 0.9 : 1 })
    if (v.result?.reason !== 'cleared') return
    const { best } = settings.getSettings()
    if (!best || v.tries < best) settings.updateSettings({ best: v.tries })
  },
  reason: (v) => (v.result!.reason === 'count' || v.result!.reason === 'draw' ? 'Every pair is found' : 'Everyone else left'),
  finish: (v) => ({ title: 'All found!', text: settings.getSettings().best === v.tries ? `${v.tries} tries. Your best so far` : `${v.tries} tries. Your best is ${settings.getSettings().best}` }),
  totals: (v) => v.active.flatMap((on, seat) => (on || score(v, seat) ? [{ seat, n: score(v, seat) }] : [])).sort((a, b) => b.n - a.n),
}

boot('memory', tableGame(def), settings.getSettings().mode)
