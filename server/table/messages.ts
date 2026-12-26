// Message validation for table rooms. The game's own rules check the action itself.
import { REACTIONS, type ClientMsg } from '../../kit/shared/table'
import { isInt, isStr, parseObject } from '../limits'

export const MAX_CONNECTIONS = 10 // 4 players plus a few reconnecting sockets
const MAX_PLY = 100_000

export function parseClientMsg<A>(text: string, parseAction: (o: unknown) => A | null): ClientMsg<A> | null {
  const o = parseObject(text)
  if (!o) return null
  switch (o.t) {
    case 'hello':
      return isStr(o.clientId, 1) && isStr(o.name, 0) ? { t: 'hello', clientId: o.clientId, name: o.name } : null
    case 'act': {
      const a = parseAction(o.a)
      return a && isInt(o.ply, 0, MAX_PLY) ? { t: 'act', a, ply: o.ply } : null
    }
    case 'react':
      return isInt(o.id, 0, REACTIONS.length - 1) ? { t: 'react', id: o.id } : null
    case 'rename':
      return isStr(o.name, 0) ? { t: 'rename', name: o.name } : null
    case 'start':
    case 'rematch':
    case 'leave':
      return { t: o.t }
    default:
      return null
  }
}
