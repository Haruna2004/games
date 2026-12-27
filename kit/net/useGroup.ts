import { useEffect, useRef, useState } from 'react'
import type { OnlineGameId } from '../shared/games'
import type { GroupState } from '../shared/group'
import { connectGroup, forgetGroup, gameUrl, rememberGroup, type GroupConnection } from './group'

export interface GroupLink {
  group: GroupState
  you: number
}

/** Inside a friend room: stay with the group. When someone picks another game, this page follows. */
export function useGroup(code: string | null, game: OnlineGameId) {
  const [link, setLink] = useState<GroupLink | null>(null)
  const conn = useRef<GroupConnection | null>(null)

  useEffect(() => {
    if (!code) return
    rememberGroup(code)
    let moving = false
    const follow = (to: OnlineGameId) => {
      if (to === game || moving) return
      moving = true
      location.replace(gameUrl(to, code))
    }
    const c = connectGroup(code, game, {
      onState(group, you) {
        setLink({ group, you })
        if (group.game) follow(group.game)
      },
      onGo: follow,
      onFull: () => setLink(null),
      onGone: () => setLink(null),
      onMoved(to) {
        moving = true
        location.replace(gameUrl(game, to))
      },
    })
    conn.current = c
    return () => {
      c.close()
      conn.current = null
      setLink(null)
    }
  }, [code, game])

  return {
    link,
    pick: (g: OnlineGameId) => conn.current?.pick(g),
    rename: (name: string) => conn.current?.rename(name),
    /** Steps out. Your place in the group is kept. */
    leave: () => {
      conn.current?.close()
      forgetGroup()
    },
  }
}
