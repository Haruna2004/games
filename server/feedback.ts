// POST /api/feedback: keeps a player's note in D1. Read them with `bun run feedback`; there is no way to read them over the web.
// The sender's address is only used to slow down floods, and is never stored.
import { parseFeedback } from '../kit/shared/feedback'

const MAX_BYTES = 4096
const MAX_PER_DAY = 500 // everyone together: a flood can't fill the database

interface FeedbackEnv {
  DB: D1Database
  FEEDBACK_LIMIT: RateLimit
}
const res = (status: number) => new Response(null, { status })

export async function handleFeedback(request: Request, env: FeedbackEnv): Promise<Response> {
  if (request.method !== 'POST') return new Response(null, { status: 405, headers: { allow: 'POST' } })
  if (request.headers.get('origin') !== new URL(request.url).origin) return res(400)
  if (Number(request.headers.get('content-length')) > MAX_BYTES) return res(400)
  const body = await request.text()
  if (body.length > MAX_BYTES) return res(400)
  let note
  try {
    note = parseFeedback(JSON.parse(body))
  } catch {
    // not JSON
  }
  if (!note) return res(400)

  const { success } = await env.FEEDBACK_LIMIT.limit({ key: request.headers.get('cf-connecting-ip') ?? 'unknown' })
  if (!success) return res(429)
  const { meta } = await env.DB.prepare("INSERT INTO feedback (kind, page, text) SELECT ?1, ?2, ?3 WHERE (SELECT count(*) FROM feedback WHERE at > datetime('now', '-1 day')) < ?4")
    .bind(note.kind, note.from, note.text, MAX_PER_DAY)
    .run()
  return res(meta.changes ? 204 : 429)
}
