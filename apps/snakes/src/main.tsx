import { boot } from '@kit/boot'
import { createSettings } from '@kit/lib/settings'
import { haptic } from '@kit/lib/sound'
import { getPieceSprite } from '@kit/render/buttons'
import { pause } from '@kit/table/bot'
import type { TableDef } from '@kit/table/def'
import { tableGame } from '@kit/table/TableGame'
import { LAST, rules, type Action, type State, type View } from '../shared/game'
import { Board } from './ui/Board'
import { Help } from './ui/Help'
import { RIDE_MS, showTime } from './ui/steps'

const settings = createSettings('snakes:settings', { players: { bot: 2, local: 2 } })

const def: TableDef<State, Action, View> = {
  id: 'snakes',
  rules,
  settings,
  Board,
  Help,
  pieces: (theme, size, dpr) => [getPieceSprite(0, theme, size, dpr), getPieceSprite(2, theme, size, dpr)],
  bots: ['Bobbin', 'Thimble', 'Button'],
  sizes: true,
  words: { invite: 'Send this to friends. Up to four can play.', create: 'Get a code to share. 2 to 4 players.', forfeit: 'Your button comes off the board and you lose this game.', share: 'Come play Snakes and Ladders with me.' },
  async bot(v, _, signal) {
    await pause(showTime(v.events) + 420, signal)
    return { t: 'roll' }
  },
  fallback: () => ({ t: 'roll' }),
  tone: (_, s) => s,
  swatch: (_, s, theme) => getPieceSprite(s, theme, 24, Math.min(3, window.devicePixelRatio || 1)),
  tag: (v, s) => `Square ${v.at[s]}`,
  react(v, { say, toast, me, nameOf }) {
    const wait = showTime(v.events)
    for (const e of v.events) {
      if (e.k === 'out') toast(`${nameOf(e.seat)} left`)
      if (e.k === 'stay' && e.seat === me) setTimeout(() => toast(`You need ${LAST - v.at[e.seat] === 1 ? 'a 1' : `${LAST - v.at[e.seat]} or less`}`), wait)
      if (e.k === 'climb' || e.k === 'slide')
        setTimeout(() => {
          haptic(e.k === 'climb' ? 14 : [20, 40, 20])
          say(e.seat, e.k === 'climb' ? 'Up I go!' : 'Oh no!')
        }, Math.max(0, wait - RIDE_MS))
    }
  },
  reason: (v) => (v.result!.reason === 'home' ? 'First to 100' : 'Everyone else left'),
}

boot('snakes', tableGame(def), settings.getSettings().mode)
