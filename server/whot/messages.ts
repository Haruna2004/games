// Message validation for Whot rooms.
import { DECK, SHAPES, type Shape } from '../../apps/whot/shared/game'
import type { ClientMsg } from '../../apps/whot/shared/protocol'
import { isInt, isStr, parseObject, parseReact, parseReport } from '../limits'
import { parseHold } from '../hold'
import { WATCH_MAX } from '../../kit/shared/watch'

export const MAX_CONNECTIONS = 10 + WATCH_MAX * 2 // 4 players and everyone watching, plus reconnecting sockets
const MAX_PLY = 1000

// Strictly validates a decoded message; returns null when malformed.
export function parseClientMsg(text: string): ClientMsg | null {
  const o = parseObject(text)
  if (!o) return null
  switch (o.t) {
    case 'hello':
      return isStr(o.clientId, 1) && isStr(o.name, 0) ? { t: 'hello', clientId: o.clientId, name: o.name } : null
    case 'play': {
      if (!isInt(o.card, 0, DECK.length - 1) || !isInt(o.ply, 0, MAX_PLY)) return null
      if (o.shape === undefined) return { t: 'play', card: o.card, ply: o.ply }
      return SHAPES.includes(o.shape as Shape) ? { t: 'play', card: o.card, shape: o.shape as Shape, ply: o.ply } : null
    }
    case 'draw':
      return isInt(o.ply, 0, MAX_PLY) ? { t: 'draw', ply: o.ply } : null
    case 'start':
      return { t: 'start' }
    case 'react':
      return parseReact(o)
    case 'hold':
      return parseHold(o)
    case 'report':
      return parseReport(o)
    case 'rename':
      return isStr(o.name, 0) ? { t: 'rename', name: o.name } : null
    case 'rematch':
      return { t: 'rematch' }
    case 'leave':
      return { t: 'leave' }
    default:
      return null
  }
}
