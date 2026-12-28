import { boot } from '@kit/boot'
import { createSettings } from '@kit/lib/settings'
import { shareText } from '@kit/lib/share'
import { haptic, playSound } from '@kit/lib/sound'
import type { TableDef, TableExtra } from '@kit/table/def'
import { tableGame } from '@kit/table/TableGame'
import { marks, newDay, resume, rules, shareable, solved, type Action, type State, type View } from '../shared/game'
import { load } from './dictionary'
import { tileSprite } from './render/art'
import { record, streakOn } from './stats'
import { Board } from './ui/Board'
import { Help } from './ui/Help'

void load()

const PRAISE = ['First try!', 'Two tries!', 'Lovely', 'Got it', 'Got it', 'Just in time']

function untilMidnight() {
  const now = new Date()
  const min = Math.ceil((new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime() - now.getTime()) / 60_000)
  return min >= 60 ? `${Math.floor(min / 60)}h ${min % 60}m` : `${min}m`
}

const def: TableDef<State, Action, View> = {
  id: 'daily',
  rules,
  settings: createSettings<TableExtra>('daily:settings', { players: { bot: 1, local: 1 } }),
  Board,
  Help,
  pieces: (theme, size, dpr) => [tileSprite('Aright', theme, size, dpr), tileSprite('Bnear', theme, size, dpr)],
  alone: 'Daily Word',
  modes: { bot: { label: 'Alone', blurb: '' } },
  deal: () => newDay(),
  save: resume,
  fixed: true,
  status: (v) => `Word ${v.day}`,
  words: { invite: '', create: '', forfeit: '', share: '' },
  tone: () => 1,
  tag: (v) => {
    const n = streakOn(v.day)
    return n > 1 ? `${n} days in a row` : `${v.guesses.length} of 6 tries`
  },
  react(v) {
    if (v.result) record(v)
    marks(v.word, v.guesses.at(-1)!).forEach((m, i) => setTimeout(() => (playSound('drop', { rate: m === 'right' ? 1.25 : m === 'near' ? 1.05 : 0.85, volume: 0.6 }), haptic(8)), i * 130))
  },
  reason: () => '',
  finish: (v, toast) => ({
    title: solved(v) ? PRAISE[v.guesses.length - 1] : `It was ${v.word}`,
    text: `${streakOn(v.day) > 1 ? `${streakOn(v.day)} days in a row. ` : ''}Next word in ${untilMidnight()}`,
    button: { label: 'Share', run: () => void shareText(shareable(v, `${location.origin}/daily/`), toast) },
  }),
}

boot('daily', tableGame(def), 'bot')
