import { boot } from '@kit/boot'
import { kept } from '@kit/lib/kept'
import { createSettings } from '@kit/lib/settings'
import { haptic, playSound } from '@kit/lib/sound'
import type { TableDef, TableExtra } from '@kit/table/def'
import { tableGame } from '@kit/table/TableGame'
import { easy, resume, rules, type Action, type State, type View } from '../shared/game'
import { cardSprite } from './render/cards'
import { Board } from './ui/Board'
import { Help } from './ui/Help'

const record = kept('solitaire', { won: 0, best: 0 })

const def: TableDef<State, Action, View> = {
  id: 'solitaire',
  rules,
  settings: createSettings<TableExtra>('solitaire:settings', { players: { bot: 1, local: 1 } }),
  Board,
  Help,
  pieces: (theme, size) => [cardSprite(0, theme, size), cardSprite(26, theme, size)],
  alone: 'Solitaire',
  modes: { bot: { label: 'Alone', blurb: '' } },
  save: resume,
  undo: true,
  status: (v) => `${v.homes.reduce((a, b) => a + b, 0)} of 52 home`,
  words: { invite: '', create: '', forfeit: '', share: '' },
  auto: (v) => {
    const a = easy(v)
    return a && { a, after: 90 }
  },
  tone: () => 2,
  tag: (v) => `${v.ply} ${v.ply === 1 ? 'move' : 'moves'}`,
  react(v) {
    if (v.last === 'home') (playSound('drop', { rate: 1.2 }), haptic(12))
    else playSound(v.last === 'round' ? 'snip' : 'tick', { rate: v.last === 'move' ? 0.9 : 1.1 })
    if (!v.result) return
    const { won, best } = record.get()
    record.set({ won: won + 1, best: best ? Math.min(best, v.ply) : v.ply })
  },
  reason: () => '',
  finish(v) {
    const { won, best } = record.get()
    return { title: 'All home!', text: `${v.ply} moves. ${won === 1 ? 'Your first win' : best === v.ply ? 'Your best so far' : `Your best is ${best}`}`, button: { label: 'Deal again' } }
  },
}

boot('solitaire', tableGame(def), 'bot')
