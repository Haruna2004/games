import { serveBot } from '@kit/table/bot'
import type { Action, View } from '../../shared/game'
import { bestMove } from './search'

serveBot<View, Action>((v, level) => ({ t: 'move', m: bestMove(v.pos, level) }))
