import { boot } from '@kit/boot'
import { kept } from '@kit/lib/kept'
import { createSettings } from '@kit/lib/settings'
import { haptic, playSound } from '@kit/lib/sound'
import { getPieceSprite } from '@kit/render/buttons'
import type { TableDef, TableExtra } from '@kit/table/def'
import { tableGame } from '@kit/table/TableGame'
import { newLevel, resume, rules, tangled, type Action, type State, type View } from '../shared/game'
import { Board } from './ui/Board'
import { Help } from './ui/Help'

const progress = kept('untangle', { level: 1 })

const def: TableDef<State, Action, View> = {
  id: 'untangle',
  rules,
  settings: createSettings<TableExtra>('untangle:settings', { players: { bot: 1, local: 1 } }),
  Board,
  Help,
  pieces: (theme, size, dpr) => [getPieceSprite(1, theme, size, dpr), getPieceSprite(3, theme, size, dpr)],
  alone: 'Untangle',
  modes: { bot: { label: 'Alone', blurb: '' } },
  deal: () => newLevel(progress.get().level),
  save: resume,
  undo: true,
  status: (v) => `Level ${v.level}`,
  words: { invite: '', create: '', forfeit: '', share: '' },
  tone: () => 1,
  tag: (v) => {
    const n = tangled(v.pins, v.threads).filter(Boolean).length
    return n ? `${n} still caught` : 'All free'
  },
  react(v) {
    playSound('drop', { volume: 0.5 })
    haptic(8)
    if (v.result && v.level >= progress.get().level) progress.set({ level: v.level + 1 })
  },
  reason: () => '',
  finish: (v) => ({ title: 'Untangled!', text: `Level ${v.level}, in ${v.ply} ${v.ply === 1 ? 'move' : 'moves'}`, button: { label: 'Next level' } }),
}

boot('untangle', tableGame(def), 'bot')
