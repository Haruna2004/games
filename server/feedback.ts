// POST /api/feedback: keeps a player's note in D1. Read them with `bun run feedback`; there is no way to read them over the web.
// The sender's address is only used to slow down floods, and is never stored.
import { parseFeedback, type Feedback } from '../kit/shared/feedback'
import { GAMES } from '../kit/shared/games'
import { escapeHtml, tell, type TelegramEnv } from './telegram'

const MAX_BYTES = 4096
const MAX_PER_DAY = 500 // everyone together: a flood can't fill the database

const MAX_PINGS_PER_DAY = 50 // later notes are saved without a message

interface FeedbackEnv extends TelegramEnv {
  DB: D1Database
  FEEDBACK_LIMIT: RateLimit
}
const res = (status: number) => new Response(null, { status })

const TITLES: Record<Feedback['kind'], string> = { game: '🎲 <b>Game request</b>', idea: '💡 <b>New idea</b>', problem: '🪡 <b>Problem</b>' }

/** The Telegram message: what it is, where from, and their words as a quote. */
export function feedbackMessage({ kind, text, from }: Feedback): string {
  return `${TITLES[kind]}${from ? ` · ${GAMES[from].name}` : ''}\n<blockquote>${escapeHtml(text)}</blockquote>`
}

/** Tells the owner. The note is already saved, so a failure here only gets logged. */
async function ping(note: Feedback, env: FeedbackEnv) {
  try {
    const today = await env.DB.prepare("SELECT count(*) AS n FROM feedback WHERE at > datetime('now', '-1 day')").first<number>('n')
    if ((today ?? 0) > MAX_PINGS_PER_DAY) return
    await tell(env, feedbackMessage(note))
  } catch (e) {
    console.error('ping failed', (e as Error).name)
  }
}

export async function handleFeedback(request: Request, env: FeedbackEnv, ctx: Pick<ExecutionContext, 'waitUntil'>): Promise<Response> {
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
  if (!meta.changes) return res(429)
  ctx.waitUntil(ping(note, env))
  return res(204)
}
