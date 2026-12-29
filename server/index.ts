import { routePartykitRequest } from 'partyserver'
import { PARTY as STITCH_PARTY } from '../apps/stitchfour/shared/protocol'
import { PARTY as WHOT_PARTY } from '../apps/whot/shared/protocol'
import { ROOM_PATH as FABRIC_PATH } from '../apps/fabricman/src/net/protocol'
import { TABLE_PARTIES } from '../kit/shared/table'
import { isMatchGame } from '../kit/shared/games'
import { GROUP_PARTY } from '../kit/shared/group'
import { LOBBY_PARTY, normalizeCode } from '../kit/shared/rooms'
import { handleAdmin } from './admin'
import { handleEvent } from './events'
import { handleFeedback } from './feedback'
import { handleGroups } from './groups'
import { handleHandoff } from './handoff'
import { passNote } from './lab'
import { moved } from './moved'
import { sendReport } from './report'
import { inviteCode, rewriteMeta } from './invite'

export { Group } from './group'
export { Handoff } from './handoff'
export { Lobby } from './lobby'
export { FabricRoom } from './fabricman/room'
export { StitchRoom } from './stitchfour/room'
export { AyoRoom, CheckersRoom, ChessRoom, DotsRoom, KnowmeRoom, LudoRoom, MemoryRoom, ScribbleRoom, SnakesRoom, TictactoeRoom, JigsawRoom, ChalkRoom, NeedleRoom } from './table/rooms'
export { WhotRoom } from './whot/room'

const notFound = () => new Response('Not found', { status: 404 })

const ROOMS: string[] = [GROUP_PARTY, WHOT_PARTY, STITCH_PARTY, ...Object.values(TABLE_PARTIES)]

/** Pages name the build's own files, so no browser may reuse an old one. The files themselves can be (public/_headers).
 *  Those rules cover missing files too, and a remembered miss would leave a page broken for good: never keep one. */
const fresh = (r: Response) => {
  const out = new Response(r.body, r)
  out.headers.set('cache-control', 'no-store')
  return out
}

/** The 404 page for people; nothing for scripts and pictures. */
async function missing(request: Request, env: Env) {
  const wantsPage = request.headers.get('accept')?.includes('text/html')
  const page = wantsPage ? await env.ASSETS.fetch(new URL('/404', request.url)) : null
  return fresh(new Response(page?.body ?? null, { status: 404, headers: page?.ok ? { 'content-type': 'text/html; charset=utf-8' } : {} }))
}

/** Only real codes and real games get a Durable Object. */
function validRoom(path: string): boolean {
  const [, party, name] = /^\/parties\/([^/]+)\/([^/]+)/.exec(path) ?? []
  if (party === LOBBY_PARTY) return isMatchGame(name)
  return ROOMS.includes(party) && normalizeCode(name) === name
}

// Static files come from Workers assets. The Worker runs first only for the pages
// (link preview tags), /parties/* (rooms) and /api/* (usage counts, feedback, the stats page).
export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url)
    const elsewhere = moved(url)
    if (elsewhere) return elsewhere
    if (url.pathname === '/api/event') return handleEvent(request, env)
    if (url.pathname === '/api/feedback' && env.MAIN && request.method === 'POST') return passNote(request, env.MAIN)
    if (url.pathname === '/api/feedback') return handleFeedback(request, env, ctx)
    if (url.pathname === '/api/groups') return handleGroups(request, env)
    if (/^\/api\/handoff(\/|$)/.test(url.pathname)) return handleHandoff(request, env)
    if (url.pathname.startsWith('/api/admin/')) return handleAdmin(request, env)
    if (url.pathname.startsWith('/api/')) return notFound()
    if (url.pathname.startsWith(FABRIC_PATH)) {
      const code = url.pathname.slice(FABRIC_PATH.length)
      return normalizeCode(code) === code ? env.FabricRoom.getByName(code).fetch(request) : notFound()
    }
    if (url.pathname.startsWith('/parties/')) {
      if (!validRoom(url.pathname)) return notFound()
      return (await routePartykitRequest(request, env as unknown as Record<string, DurableObjectNamespace>)) ?? notFound()
    }
    const res = await env.ASSETS.fetch(request)
    const isHtml = res.headers.get('content-type')?.includes('text/html')
    if (res.status === 404) return missing(request, env)
    return request.method === 'GET' && isHtml && res.ok ? fresh(rewriteMeta(res, url, inviteCode(url))) : res
  },
  scheduled: (_event, env) => sendReport(env),
} satisfies ExportedHandler<Env>
