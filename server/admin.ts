// /api/admin/*: the numbers behind /admin/stats, for whoever knows the passcode (the secret ADMIN_PASSCODE).
// A short passcode is only as good as the limit on guesses, so wrong ones are capped per day for everyone together.
// A device that got in keeps a random token for a month; changing the passcode signs every device out.
import { periodStart } from '../kit/shared/events'

const COOKIE = 'admin'
const SESSION_DAYS = 30
export const MAX_WRONG_PER_DAY = 30
export const RANGES = [1, 7, 30, 0] // days; 0 = everything

export interface AdminEnv {
  DB: D1Database
  ADMIN_LIMIT: RateLimit
  ADMIN_PASSCODE?: string
}

const reply = (status: number, body: unknown = null, headers: Record<string, string> = {}) =>
  new Response(body === null ? null : JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers } })

async function hash(text: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')
}

const cookie = (value: string, maxAge: number) => `${COOKIE}=${value}; Path=/api/admin; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Strict`
const tokenOf = (request: Request) => /(?:^|;\s*)admin=([0-9a-f-]{36})(?:;|$)/.exec(request.headers.get('cookie') ?? '')?.[1]

async function login(request: Request, env: AdminEnv, passcode: string): Promise<Response> {
  const { success } = await env.ADMIN_LIMIT.limit({ key: request.headers.get('cf-connecting-ip') ?? 'unknown' })
  if (!success) return reply(429)
  let given: unknown
  try {
    given = ((await request.json()) as { passcode?: unknown } | null)?.passcode
  } catch {
    // not JSON
  }
  if (typeof given !== 'string' || given.length > 64) return reply(400)

  // counted before it's checked, so many at once can't slip past the limit
  const n = await env.DB.prepare("INSERT INTO admin_tries (day, n) VALUES (date('now'), 1) ON CONFLICT DO UPDATE SET n = n + 1 RETURNING n").first<number>('n')
  if ((n ?? Infinity) > MAX_WRONG_PER_DAY) return reply(429)
  if ((await hash(given)) !== (await hash(passcode))) return reply(401)

  const token = crypto.randomUUID()
  await env.DB.batch([
    env.DB.prepare("UPDATE admin_tries SET n = n - 1 WHERE day = date('now')"), // only wrong ones count
    env.DB.prepare("DELETE FROM admin_sessions WHERE until < date('now')"),
    env.DB.prepare("INSERT INTO admin_sessions (token, until) VALUES (?1, date('now', ?2))").bind(await hash(token + passcode), `+${SESSION_DAYS} days`),
  ])
  return reply(204, null, { 'set-cookie': cookie(token, SESSION_DAYS * 86_400) })
}

export async function handleAdmin(request: Request, env: AdminEnv): Promise<Response> {
  const url = new URL(request.url)
  const passcode = env.ADMIN_PASSCODE
  if (!passcode) return reply(503)
  const post = request.method === 'POST'
  if (post && request.headers.get('origin') !== url.origin) return reply(400)
  if (post && url.pathname === '/api/admin/login') return login(request, env, passcode)

  const token = tokenOf(request)
  const session = token && (await hash(token + passcode))
  if (post && url.pathname === '/api/admin/logout') {
    if (session) await env.DB.prepare('DELETE FROM admin_sessions WHERE token = ?1').bind(session).run()
    return reply(204, null, { 'set-cookie': cookie('', 0) })
  }
  if (request.method !== 'GET' || url.pathname !== '/api/admin/stats') return reply(404)
  if (!session || !(await env.DB.prepare("SELECT 1 FROM admin_sessions WHERE token = ?1 AND until >= date('now')").bind(session).first())) return reply(401)

  const days = Number(url.searchParams.get('days'))
  if (!RANGES.includes(days)) return reply(400)
  // twice the range, to compare with the days before. Counting starts with the first report; earlier days were our own testing.
  const today = Math.floor(Date.now() / 86_400_000)
  const from = days ? Math.max(periodStart(0), today - days * 2 + 1) : periodStart(0)
  const { results } = await env.DB.prepare(
    "SELECT day, name, game, detail, n FROM stats WHERE day >= ?1 UNION ALL SELECT date(at), 'note', '', '', count(*) FROM feedback WHERE at >= ?1 GROUP BY date(at)",
  )
    .bind(new Date(from * 86_400_000).toISOString().slice(0, 10))
    .all()
  return reply(200, { today, start: periodStart(0), rows: results })
}
