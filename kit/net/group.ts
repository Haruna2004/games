// The group connection: keeps friends together from game to game. No framework, so the hub uses it too.
import { PartySocket } from 'partysocket'
import { ONLINE_GAMES, type OnlineGameId } from '../shared/games'
import { GROUP_PARTY, type GroupClientMsg, type GroupServerMsg, type GroupState, type Place } from '../shared/group'
import { getProfile } from '../lib/profile'
import { normalizeCode } from '../shared/rooms'

const KEY = 'games:group' // per tab, like the games' own room codes

export function rememberGroup(code: string) {
  try {
    sessionStorage.setItem(KEY, code)
  } catch {
    // storage blocked: the code in the link still works
  }
}

export function rememberedGroup(): string | null {
  try {
    return normalizeCode(sessionStorage.getItem(KEY) ?? '')
  } catch {
    return null
  }
}

/** Left the group: no page should walk back into its rooms. */
export function forgetGroup() {
  try {
    sessionStorage.removeItem(KEY)
    for (const g of ONLINE_GAMES) {
      sessionStorage.removeItem(`${g}:room`)
      sessionStorage.removeItem(`${g}:matched`)
    }
  } catch {
    // storage blocked: nothing was kept
  }
}

export const groupLink = (code: string) => `${location.origin}/?room=${code}`
export const gameUrl = (game: OnlineGameId, code: string) => `/${game}/?room=${code}`

export interface GroupHandlers {
  onState: (group: GroupState, you: number) => void
  onGo: (game: OnlineGameId) => void
  onFull: () => void
  onLink?: (open: boolean) => void
}

export function connectGroup(code: string, at: Place, on: GroupHandlers) {
  const s = new PartySocket({ host: location.host, party: GROUP_PARTY, room: code })
  const send = (m: GroupClientMsg) => s.send(JSON.stringify(m))
  s.addEventListener('open', () => {
    const { clientId, name } = getProfile()
    send({ t: 'hello', clientId, name, at })
    on.onLink?.(true)
  })
  s.addEventListener('close', () => on.onLink?.(false))
  s.addEventListener('message', (e: MessageEvent) => {
    let m: GroupServerMsg
    try {
      m = JSON.parse(e.data)
    } catch {
      return
    }
    if (m.t === 'state') on.onState(m.group, m.you)
    else if (m.t === 'go') on.onGo(m.game)
    else if (m.code === 'full') {
      s.close()
      on.onFull()
    }
  })
  return {
    pick: (game: OnlineGameId) => send({ t: 'pick', game }),
    rename: (name: string) => send({ t: 'rename', name }),
    leave() {
      if (s.readyState === WebSocket.OPEN) send({ t: 'leave' })
      s.close()
    },
    close: () => s.close(),
  }
}

export type GroupConnection = ReturnType<typeof connectGroup>
