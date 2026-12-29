// The experimental site keeps no database. Players' notes go to the main site's inbox, marked.
import { FEEDBACK_MAX, parseFeedback } from '../kit/shared/feedback'

const SITE = 'https://fabricgames.live'

export async function passNote(request: Request, main: Fetcher): Promise<Response> {
  if (request.headers.get('origin') !== new URL(request.url).origin || Number(request.headers.get('content-length')) > 4096) return new Response(null, { status: 400 })
  const note = parseFeedback(await request.json().catch(() => null))
  if (!note) return new Response(null, { status: 400 })
  const headers = { origin: SITE, 'content-type': 'application/json', 'cf-connecting-ip': request.headers.get('cf-connecting-ip') ?? 'unknown' }
  return main.fetch(`${SITE}/api/feedback`, { method: 'POST', headers, body: JSON.stringify({ ...note, text: `Experimental: ${note.text}`.slice(0, FEEDBACK_MAX) }) })
}
