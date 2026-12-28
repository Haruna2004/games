import { boot } from '@kit/boot'
import { createSettings } from '@kit/lib/settings'
import { haptic, playSound } from '@kit/lib/sound'
import { SCENES } from '@kit/pictures/scenes'
import { getPieceSprite } from '@kit/render/buttons'
import type { TableDef, TableExtra } from '@kit/table/def'
import { tableGame } from '@kit/table/TableGame'
import { left, percent, resume, rules, type Action, type State, type View } from '../shared/game'
import { flush, keep } from './shelf'
import { Board } from './ui/Board'
import { Help } from './ui/Help'

let threads = -1 // still to finish
let ticked = 0

const def: TableDef<State, Action, View> = {
  id: 'colour',
  rules,
  settings: createSettings<TableExtra>('colour:settings', { players: { bot: 1, local: 1 } }),
  Board,
  Help,
  pieces: (theme, size, dpr) => [getPieceSprite(0, theme, size, dpr), getPieceSprite(1, theme, size, dpr)],
  alone: 'Colour by Stitch',
  modes: { bot: { label: 'Alone', blurb: '' } },
  save: resume,
  fixed: true,
  status: (v) => (v.pic ? SCENES[v.pic].name : 'Pick a picture'),
  words: { invite: '', create: '', forfeit: '', share: '' },
  tone: () => 0,
  tag: (v) => (v.pic ? `${percent(v.sewn)}% sewn` : 'Choosing'),
  react(v) {
    if (!v.pic) return
    keep(v)
    if (v.result) flush()
    const now = left(v).filter(Boolean).length
    if (threads > 0 && now === threads - 1) {
      playSound('drop', { rate: 1.2 })
      haptic([10, 30, 14])
    } else if (performance.now() - ticked > 70) {
      ticked = performance.now()
      playSound('tick', { volume: 0.35, rate: 0.95 + Math.random() * 0.2 })
      haptic(5)
    }
    threads = now
  },
  reason: () => '',
  finish: (v) => ({ title: 'All sewn!', text: v.pic ? SCENES[v.pic].name : '', button: { label: 'New picture' } }),
}

boot('colour', tableGame(def), 'bot')
