import { boot } from '@kit/boot'
import { createSettings } from '@kit/lib/settings'
import { haptic, playSound } from '@kit/lib/sound'
import { SCENES } from '@kit/pictures/scenes'
import { getPieceSprite } from '@kit/render/buttons'
import type { TableDef, TableExtra } from '@kit/table/def'
import { tableGame } from '@kit/table/TableGame'
import { resume, rules, sewn, type Action, type State, type View } from '../shared/game'
import { prefs } from './prefs'
import { Board } from './ui/Board'
import { Help } from './ui/Help'

let before = 0

const def: TableDef<State, Action, View> = {
  id: 'jigsaw',
  rules,
  settings: createSettings<TableExtra>('jigsaw:settings', { players: { bot: 1, local: 1 } }),
  Board,
  Help,
  pieces: (theme, size, dpr) => [getPieceSprite(2, theme, size, dpr), getPieceSprite(1, theme, size, dpr)],
  alone: 'Jigsaw',
  modes: { bot: { label: 'Alone', blurb: 'Your own table. It keeps your place.' }, online: { label: 'Together', blurb: 'Friends help on the same quilt.' } },
  friendsOnly: true,
  together: true,
  save: resume,
  status: (v) => (v.pic ? `${sewn(v)} of ${v.n * v.n}` : 'Pick a picture'),
  words: { invite: 'Send this to friends. Up to eight can help.', create: 'Get a code to share. Up to 8 friends on one quilt.', forfeit: 'The others can finish it without you.', share: 'Come do a jigsaw with me.' },
  tone: (_, s) => s % 4,
  tag: (v, s) => (v.pic ? `${sewn(v, s)} sewn in` : 'Choosing'),
  react(v) {
    const now = sewn(v)
    if (now > before) (playSound('drop', { rate: 1.1 }), haptic([10, 30, 14]))
    before = now
    if (v.result?.reason !== 'solved') return
    const key = `${v.pic}${v.n}`
    if (!prefs.get().done.includes(key)) prefs.set({ done: [...prefs.get().done, key] })
  },
  reason: () => '',
  finish: (v) => ({ title: v.pic ? 'All sewn in!' : 'Everyone left', text: v.pic ? `${SCENES[v.pic].name}, ${v.n * v.n} pieces` : '', button: { label: 'New picture' } }),
  totals: (v) => v.active.flatMap((on, seat) => (on || sewn(v, seat) ? [{ seat, n: sewn(v, seat) }] : [])).sort((a, b) => b.n - a.n),
}

boot('jigsaw', tableGame(def), 'bot')
