import { serveBot } from '@kit/table/bot'
import type { Action, View } from '../../shared/game'
import { bestHop } from './search'

serveBot<View, Action>((v, level) => {
  const [from, to] = bestHop(v.pos, level)
  return { t: 'hop', from, to }
})
