import { boot } from '@kit/boot'
import { createSettings } from '@kit/lib/settings'
import { haptic, playSound } from '@kit/lib/sound'
import { getPieceSprite } from '@kit/render/buttons'
import type { TableDef } from '@kit/table/def'
import { tableGame } from '@kit/table/TableGame'
import { axisOf, rules, type Action, type State, type View } from '../shared/game'
import { HOLES, nameOfPattern } from '../shared/patterns'
import { prefs } from './prefs'
import { Board } from './ui/Board'
import { Help } from './ui/Help'

let last = { next: 1, slips: 0 }
const slips = (n: number) => (n ? `${n} ${n === 1 ? 'slip' : 'slips'}` : 'No slips')

const def: TableDef<State, Action, View> = {
  id: 'needle',
  rules,
  settings: createSettings('needle:settings', { players: { bot: 1, local: 2 } }),
  Board,
  Help,
  pieces: (theme, size, dpr) => [getPieceSprite(0, theme, size, dpr), getPieceSprite(1, theme, size, dpr)],
  friendsOnly: true,
  together: true,
  modes: { local: { label: 'One phone', blurb: 'Side by side, a thumb each.' }, online: { label: 'Online', blurb: 'A phone each. Better on a call.' } },
  words: { invite: 'Send this to a friend. It takes two.', create: 'Two hands, one needle. Get a code to share.', forfeit: 'It takes two, so this one ends.', share: 'Come sew something with me. It takes two.' },
  status: (v) => (v.pattern ? `${nameOfPattern(v.pattern)}, ${v.next - 1} of ${HOLES[v.pattern].length - 1}` : 'Pick a shape'),
  tone: (_, s) => s,
  tag: (v, s) => (axisOf(v, s) ? 'Up and down' : 'Side to side'),
  react(v) {
    if (v.slips > last.slips) {
      playSound('undo', { volume: 0.7 })
      haptic([30, 40, 30])
    } else if (v.next > last.next) {
      playSound('drop', { volume: 0.55, rate: 0.95 + (v.next % 5) * 0.05 })
      haptic(10)
    }
    last = { next: v.next, slips: v.slips }
    if (v.result?.reason !== 'solved') return
    const { best } = prefs.get()
    if (v.slips < (best[v.pattern!] ?? Infinity)) prefs.set({ best: { ...best, [v.pattern!]: v.slips } })
  },
  reason: () => '',
  finish: (v) =>
    v.result?.reason === 'solved' ? { title: v.slips ? 'Sewn together!' : 'Perfect!', text: `${nameOfPattern(v.pattern!)}. ${slips(v.slips)}.`, button: { label: 'Another one' } } : { title: 'It takes two', text: 'The other hand left', button: { label: 'Another one' } },
}

boot('needle', tableGame(def), 'local')
