// The group connection: keeps friends together from game to game. No framework, so the hub uses it too.
import { PartySocket } from 'partysocket'
import { ONLINE_GAMES, type OnlineGameId } from '../shared/games'
import { GROUPS_MAX, GROUP_PARTY, type GroupClientMsg, type GroupPeek, type GroupServerMsg, type GroupState, type Place } from '../shared/group'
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

// ---------- your groups: the ones you can go back to ----------

const SAVED = 'games:groups'
const KEEP_MS = 90 * 24 * 60 * 60 * 1000 // the server forgets them then too

export interface SavedGroup {
  code: string
  title: string
  others: string[]
  at: number // last time you were in it
}

export function savedGroups(): SavedGroup[] {
  try {
    const all = JSON.parse(localStorage.getItem(SAVED) ?? '[]') as SavedGroup[]
    return all.filter((g) => normalizeCode(g.code) === g.code && Date.now() - g.at < KEEP_MS)
  } catch {
    return []
  }
}

function writeGroups(all: SavedGroup[]) {
  try {
    localStorage.setItem(SAVED, JSON.stringify(all.sort((a, b) => b.at - a.at).slice(0, GROUPS_MAX)))
  } catch {
    // storage blocked: the link still works
  }
}

export const unsaveGroup = (code: string) => writeGroups(savedGroups().filter((g) => g.code !== code))

/** A group is worth keeping once a friend has been in it, or it has a name. */
function saveGroup(g: GroupState, you: number) {
  const others = g.members.filter((m) => m.id !== you).map((m) => m.name)
  if (!others.length && !g.title) return unsaveGroup(g.code)
  writeGroups([{ code: g.code, title: g.title, others, at: Date.now() }, ...savedGroups().filter((s) => s.code !== g.code)])
}

/** Asks how each one is doing, and tidies the list: new codes are followed, forgotten groups go. */
export async function peekGroups(): Promise<GroupPeek[]> {
  const codes = savedGroups().map((g) => g.code)
  if (!codes.length) return []
  const r = await fetch('/api/groups', { method: 'POST', body: JSON.stringify({ clientId: getProfile().clientId, codes }) })
  if (!r.ok) throw new Error(String(r.status))
  const now = (await r.json()) as GroupPeek[]
  const by = new Map(now.map((p) => [p.was, p]))
  writeGroups(
    savedGroups().flatMap((g) => {
      const p = by.get(g.code)
      return !p ? [g] : 'gone' in p ? [] : [{ code: p.code, title: p.title, others: p.others, at: g.at }]
    }),
  )
  return now
}

export const groupLink = (code: string) => `${location.origin}/?room=${code}`
export const gameUrl = (game: OnlineGameId, code: string) => `/${game}/?room=${code}`

export interface GroupHandlers {
  onState: (group: GroupState, you: number) => void
  onGo: (game: OnlineGameId) => void
  onFull: () => void
  onGone: (why: string) => void // the code was changed, and you're not in the group any more
  onMoved: (code: string) => void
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
    if (m.t === 'state') {
      saveGroup(m.group, m.you)
      on.onState(m.group, m.you)
    } else if (m.t === 'go') on.onGo(m.game)
    else {
      s.close()
      if (m.t === 'moved') {
        const to = m.code
        writeGroups(savedGroups().filter((g) => g.code !== to).map((g) => (g.code === code ? { ...g, code: to } : g)))
        on.onMoved(to)
      } else if (m.code === 'gone') {
        unsaveGroup(code)
        on.onGone(m.message)
      } else on.onFull()
    }
  })
  return {
    pick: (game: OnlineGameId) => send({ t: 'pick', game }),
    rename: (name: string) => send({ t: 'rename', name }),
    title: (title: string) => send({ t: 'title', title }),
    remove: (id: number) => send({ t: 'remove', id }),
    /** For good. To only step out, close(): your place and wins are kept. */
    leave() {
      unsaveGroup(code)
      if (s.readyState === WebSocket.OPEN) send({ t: 'leave' })
      s.close()
    },
    close: () => s.close(),
  }
}

export type GroupConnection = ReturnType<typeof connectGroup>
