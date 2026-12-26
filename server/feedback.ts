// POST /api/feedback: keeps a player's note in D1. Read them with `bun run feedback`; there is no way to read them over the web.
// The sender's address is only used to slow down floods, and is never stored.
import { parseFeedback, type Feedback } from '../kit/shared/feedback'
import { GAMES } from '../kit/shared/games'

const MAX_BYTES = 4096
const MAX_PER_DAY = 500 // everyone together: a flood can't fill the database

const MAX_PINGS_PER_DAY = 50 // later notes are saved without a message

interface FeedbackEnv {
  DB: D1Database
  FEEDBACK_LIMIT: RateLimit
  // secrets; without them notes are only saved
  TELEGRAM_BOT_TOKEN?: string
  TELEGRAM_CHAT_ID?: string
}
const res = (status: number) => new Response(null, { status })

const TITLES: Record<Feedback['kind'], string> = { game: '🎲 <b>Game request</b>', idea: '💡 <b>New idea</b>', problem: '🪡 <b>Problem</b>' }

/** The Telegram message: what it is, where from, and their words as a quote. */
export function feedbackMessage({ kind, text, from }: Feedback): string {
  const safe = text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  return `${TITLES[kind]}${from ? ` · ${GAMES[from].name}` : ''}\n<blockquote>${safe}</blockquote>`
}

/** Tells the owner. The note is already saved, so a failure here only gets logged. */
async function ping(note: Feedback, env: FeedbackEnv) {
  const { TELEGRAM_BOT_TOKEN: token, TELEGRAM_CHAT_ID: chat } = env
  if (!token || !chat) return
  try {
    const today = await env.DB.prepare("SELECT count(*) AS n FROM feedback WHERE at > datetime('now', '-1 day')").first<number>('n')
    if ((today ?? 0) > MAX_PINGS_PER_DAY) return
    const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: chat, text: feedbackMessage(note), parse_mode: 'HTML', link_preview_options: { is_disabled: true } }),
      signal: AbortSignal.timeout(8000),
    })
    if (!r.ok) console.error('telegram said', r.status, await r.text())
  } catch (e) {
    console.error('telegram failed', (e as Error).name) // never the address: it holds the token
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
