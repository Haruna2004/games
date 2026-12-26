// Which room this tab is in. ?room=CODE joins straight away; the address is then cleaned so it isn't
// shared by accident. The room is kept per tab, so a reload rejoins the same game.
import { normalizeCode } from '../shared/rooms'

export function openSession(game: string) {
  const ROOM = `${game}:room`
  const MATCHED = `${game}:matched` // came from Find a player
  const raw = new URLSearchParams(location.search).get('room')
  if (raw !== null) history.replaceState(null, '', location.pathname + location.hash)
  const linked = raw === null ? null : normalizeCode(raw)
  let kept: string | null = null
  let matched = false
  try {
    kept = normalizeCode(sessionStorage.getItem(ROOM) ?? '')
    matched = !linked && !!kept && sessionStorage.getItem(MATCHED) === '1'
  } catch {
    // storage blocked
  }
  return {
    fromLink: !!linked,
    badLink: raw !== null && !linked,
    code: raw === null ? kept : linked,
    matched,
    remember(code: string | null, matched: boolean) {
      try {
        if (code) sessionStorage.setItem(ROOM, code)
        else sessionStorage.removeItem(ROOM)
        if (code && matched) sessionStorage.setItem(MATCHED, '1')
        else sessionStorage.removeItem(MATCHED)
      } catch {
        // storage blocked: reload just won't rejoin
      }
    },
  }
}
