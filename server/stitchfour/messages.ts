// Message validation for Stitch Four rooms.
import { COLS, ROWS } from '../../apps/stitchfour/shared/game'
import type { ClientMsg } from '../../apps/stitchfour/shared/protocol'
import { isInt, isStr, parseObject, parseReact, parseReport } from '../limits'
import { parseHold } from '../hold'
import { WATCH_MAX } from '../../kit/shared/watch'

export const MAX_CONNECTIONS = 6 + WATCH_MAX * 2 // 2 players and everyone watching, plus reconnecting sockets

// Strictly validates a decoded message; returns null when malformed.
export function parseClientMsg(text: string): ClientMsg | null {
  const o = parseObject(text)
  if (!o) return null
  switch (o.t) {
    case 'hello':
      return isStr(o.clientId, 1) && isStr(o.name, 0) ? { t: 'hello', clientId: o.clientId, name: o.name } : null
    case 'move':
      return isInt(o.col, 0, COLS - 1) && isInt(o.ply, 0, COLS * ROWS) ? { t: 'move', col: o.col, ply: o.ply } : null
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
