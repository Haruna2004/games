// POST /api/groups: what your saved groups look like right now. You only see groups you're in.
import { getServerByName } from 'partyserver'
import type { GroupPeek } from '../kit/shared/group'
import { parsePeek } from './groupRules'

const MAX_BYTES = 1024
const res = (status: number) => new Response(null, { status })

async function peek(env: Env, clientId: string, was: string): Promise<GroupPeek> {
  let code = was
  for (let hops = 0; hops < 5; hops++) {
    const g = await (await getServerByName(env.Group, code)).peek(clientId)
    if (!g) break
    if (!('moved' in g)) return { was, code, ...g }
    code = g.moved
  }
  return { was, gone: true }
}

export async function handleGroups(request: Request, env: Env): Promise<Response> {
  if (request.method !== 'POST') return new Response(null, { status: 405, headers: { allow: 'POST' } })
  if (request.headers.get('origin') !== new URL(request.url).origin) return res(400)
  const body = await request.text()
  const ask = body.length > MAX_BYTES ? null : parsePeek(body)
  if (!ask) return res(400)
  const { success } = await env.EVENT_LIMIT.limit({ key: `groups:${request.headers.get('cf-connecting-ip') ?? 'unknown'}` })
  if (!success) return res(429)
  return Response.json(await Promise.all(ask.codes.map((c) => peek(env, ask.clientId, c))), { headers: { 'cache-control': 'no-store' } })
}
