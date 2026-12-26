import { boot } from '@kit/boot'
import { createSettings } from '@kit/lib/settings'
import { haptic, playSound } from '@kit/lib/sound'
import { workerBot } from '@kit/table/bot'
import type { TableDef } from '@kit/table/def'
import { levelInfo } from '@kit/table/Dialogs'
import { tableGame } from '@kit/table/TableGame'
import { BLANK, LETTERS, rules, type Action, type State, type View } from '../shared/game'
import { Board } from './ui/Board'
import { Help } from './ui/Help'
import { loadWords } from './words'

void loadWords().catch(() => {}) // the board says so if it fails

const settings = createSettings('patchwords:settings', { players: { bot: 2, local: 2 } })
const think = workerBot<View, Action>(() => new Worker(new URL('./bot/bot.worker.ts', import.meta.url), { type: 'module' }))

/** A letter as an image, for the "find a player" screen. */
function letterSprite(l: string, size: number, dpr: number) {
  const px = Math.round(size * dpr)
  const c = Object.assign(document.createElement('canvas'), { width: px, height: px })
  const x = c.getContext('2d')!
  x.scale(px / 100, px / 100)
  x.fillStyle = '#f7efdf'
  x.beginPath()
  x.roundRect(8, 8, 84, 84, 14)
  x.fill()
  x.strokeStyle = 'rgba(125,28,54,.45)'
  x.lineWidth = 3
  x.setLineDash([8, 6])
  x.beginPath()
  x.roundRect(15, 15, 70, 70, 9)
  x.stroke()
  x.fillStyle = '#7d1c36'
  x.textAlign = 'center'
  x.font = '700 54px Lora, Georgia, serif'
  x.fillText(l, 48, 68)
  x.font = '700 16px Inter Variable, sans-serif'
  x.fillText(l === BLANK ? '' : String(LETTERS[l][0]), 76, 79)
  return c.toDataURL()
}

const def: TableDef<State, Action, View> = {
  id: 'patchwords',
  rules,
  settings,
  Board,
  Help,
  pieces: (_, size, dpr) => [letterSprite('P', size, dpr), letterSprite('W', size, dpr)],
  levels: levelInfo('Short, simple words.', 'Knows a fair few.', 'Swallowed the dictionary.'),
  bots: ['Bobbin', 'Thimble', 'Button'],
  sizes: true,
  secret: true,
  words: { invite: 'Send this to friends. Up to four can play.', create: 'Get a code to share. 2 to 4 players.', forfeit: 'Your letters go back in the bag and you lose this game.', share: 'Come play Patchwords with me.' },
  async bot(v, level, signal) {
    const [a] = await Promise.all([think(v, level, signal, 1100), loadWords()])
    return a
  },
  fallback: () => ({ t: 'pass' }),
  tone: (_, s) => s,
  tag: (v, s) => `${v.scores[s]} points`,
  react(v, { me, say, toast, nameOf }) {
    const tell = (seat: number, text: string) => seat !== me && say(seat, text) // your own would cover the buttons
    for (const e of v.events) {
      if (e.k === 'place') {
        playSound('drop')
        if (e.seat !== me) haptic(12)
        tell(e.seat, `${e.words[0]} +${e.score}`)
        if (e.at.length === 7) toast('All seven! 50 extra')
      } else if (e.k === 'swap') tell(e.seat, `Swapped ${e.n}`)
      else if (e.k === 'pass') tell(e.seat, e.slow ? 'Too slow' : 'Pass')
      else toast(`${nameOf(e.seat)} left`)
    }
  },
  reason: (v) => ({ empty: 'Letters all used up', count: 'Nobody could go', draw: 'Level on points' })[v.result!.reason as string] ?? 'Everyone else left',
  totals: (v) => v.scores.flatMap((n, seat) => (v.active[seat] ? [{ seat, n }] : [])).sort((a, b) => b.n - a.n),
}

boot('patchwords', tableGame(def), settings.getSettings().mode)
