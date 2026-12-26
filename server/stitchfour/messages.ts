// Message validation for Stitch Four rooms.
import { COLS, ROWS } from '../../apps/stitchfour/shared/game'
import { REACTIONS, type ClientMsg } from '../../apps/stitchfour/shared/protocol'
import { isInt, isStr, parseObject } from '../limits'

export const MAX_CONNECTIONS = 6 // 2 players plus a few reconnecting sockets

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
      return isInt(o.id, 0, REACTIONS.length - 1) ? { t: 'react', id: o.id } : null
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
