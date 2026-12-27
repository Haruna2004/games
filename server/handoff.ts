// Moving to another device. POST /api/handoff keeps your things under a new code;
// POST /api/handoff/CODE hands them over, once. Unclaimed ones are deleted after ten minutes.
import { DurableObject } from 'cloudflare:workers'
import { HANDOFF_MINUTES, parseHandoff, type Handoff as Things } from '../kit/shared/handoff'
import { normalizeCode, randomCode } from '../kit/shared/rooms'

const MAX_BYTES = 64_000
const LIFE_MS = HANDOFF_MINUTES * 60_000
const res = (status: number) => new Response(null, { status })
const secure = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32

// One Durable Object per code, so two devices can never both claim it.
export class Handoff extends DurableObject<Env> {
  async keep(things: Things): Promise<boolean> {
    if (await this.ctx.storage.get('things')) return false // someone else's code
    await this.ctx.storage.put({ things, until: Date.now() + LIFE_MS })
    await this.ctx.storage.setAlarm(Date.now() + LIFE_MS)
    return true
  }

  async take(): Promise<Things | null> {
    const [things, until] = await Promise.all([this.ctx.storage.get<Things>('things'), this.ctx.storage.get<number>('until')])
    if (!things) return null
    await this.alarm()
    return Date.now() < (until ?? 0) ? things : null
  }

  async alarm() {
    await this.ctx.storage.deleteAlarm()
    await this.ctx.storage.deleteAll()
  }
}

export async function handleHandoff(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url)
  if (request.method !== 'POST') return new Response(null, { status: 405, headers: { allow: 'POST' } })
  if (request.headers.get('origin') !== url.origin) return res(400)
  // few tries a minute, so codes can't be guessed
  const { success } = await env.FEEDBACK_LIMIT.limit({ key: `handoff:${request.headers.get('cf-connecting-ip') ?? 'unknown'}` })
  if (!success) return res(429)
  const json = (body: unknown) => Response.json(body, { headers: { 'cache-control': 'no-store' } })

  const asked = url.pathname.slice('/api/handoff/'.length)
  if (asked) {
    if (normalizeCode(asked) !== asked) return res(404)
    const things = await env.Handoff.getByName(asked).take()
    return things ? json(things) : res(404)
  }

  const body = await request.text()
  let things: Things | null = null
  try {
    if (body.length <= MAX_BYTES) things = parseHandoff(JSON.parse(body))
  } catch {
    // not JSON
  }
  if (!things) return res(400)
  for (let i = 0; i < 3; i++) {
    const code = randomCode(secure)
    if (await env.Handoff.getByName(code).keep(things)) return json({ code })
  }
  return res(503)
}
