import { afterEach, describe, expect, it, vi } from 'vitest'
import { FEEDBACK_MAX, parseFeedback } from '../kit/shared/feedback'
import { feedbackMessage, handleFeedback } from './feedback'

const ok = { kind: 'game', text: 'Ayo please', from: null }

describe('feedback', () => {
  it('tidies what people write', () => {
    expect(parseFeedback({ ...ok, text: '  Ayo \u0000  please\r\n\n\n\nthanks ', from: 'ludo', extra: 1 })).toEqual({ kind: 'game', text: 'Ayo please\n\nthanks', from: 'ludo' })
    expect(parseFeedback({ ...ok, text: 'Ẹ jọ̀ọ́, ayò 👍🏾' })?.text).toBe('Ẹ jọ̀ọ́, ayò 👍🏾')
  })
  it('rejects the rest', () => {
    for (const bad of [null, 'x', {}, { ...ok, kind: 'spam' }, { ...ok, text: ' ' }, { ...ok, text: 5 }, { ...ok, text: 'x'.repeat(FEEDBACK_MAX + 1) }, { ...ok, from: 'nope' }, { kind: 'game', text: 'hey' }]) expect(parseFeedback(bad)).toBeNull()
  })

  const send = (init: RequestInit, { limited = false, full = false, today = 1, secrets = {} } = {}) => {
    const saved: unknown[][] = []
    const env = {
      FEEDBACK_LIMIT: { limit: async () => ({ success: !limited }) },
      ...secrets,
      DB: { prepare: () => ({ first: async () => today, bind: (...v: unknown[]) => ({ run: async () => (full ? { meta: { changes: 0 } } : (saved.push(v), { meta: { changes: 1 } })) }) }) },
    } as unknown as Parameters<typeof handleFeedback>[1]
    const later: Promise<unknown>[] = []
    return handleFeedback(new Request('https://games.test/api/feedback', init), env, { waitUntil: (p) => void later.push(p) }).then(async (r) => (await Promise.all(later), [r.status, saved] as const))
  }
  const post = (body: unknown, origin = 'https://games.test'): RequestInit => ({ method: 'POST', body: JSON.stringify(body), headers: { origin } })
  it('saves a good note and nothing about who sent it', async () => {
    const [status, saved] = await send(post(ok))
    expect(status).toBe(204)
    expect(saved).toEqual([['game', null, 'Ayo please', 500]])
  })
  afterEach(() => vi.unstubAllGlobals())
  it('quotes the note for Telegram, with nothing in it read as markup', () => {
    expect(feedbackMessage({ kind: 'game', text: 'Ayo please', from: null })).toBe('🎲 <b>Game request</b>\n<blockquote>Ayo please</blockquote>')
    expect(feedbackMessage({ kind: 'problem', text: '</blockquote><a href="x">&', from: 'ludo' })).toBe('🪡 <b>Problem</b> · Ludo\n<blockquote>&lt;/blockquote&gt;&lt;a href="x"&gt;&amp;</blockquote>')
  })
  it('announces saved notes, up to a point, and shrugs off a failure', async () => {
    const secrets = { TELEGRAM_BOT_TOKEN: 't', TELEGRAM_CHAT_ID: '7' }
    const call = vi.fn(async (_url: string, _init: RequestInit) => new Response('{}'))
    vi.stubGlobal('fetch', call)
    await send(post(ok))
    await send(post(ok), { secrets, today: 51 })
    await send(post(ok), { secrets, full: true })
    expect(call).not.toHaveBeenCalled()
    await send(post(ok), { secrets, today: 50 })
    expect(call.mock.calls[0][0]).toBe('https://api.telegram.org/bott/sendMessage')
    expect(JSON.parse(call.mock.calls[0][1].body as string)).toMatchObject({ chat_id: '7', parse_mode: 'HTML' })
    vi.spyOn(console, 'error').mockImplementationOnce(() => {})
    call.mockRejectedValueOnce(new Error('down'))
    expect((await send(post(ok), { secrets }))[0]).toBe(204)
  })
  it('turns away other sites, bad notes and floods', async () => {
    expect((await send({ method: 'GET' }))[0]).toBe(405)
    expect((await send(post(ok, 'https://evil.test')))[0]).toBe(400)
    expect((await send(post({ kind: 'game' })))[0]).toBe(400)
    expect((await send(post(ok), { limited: true }))[0]).toBe(429)
    expect((await send(post(ok), { full: true }))[0]).toBe(429)
  })
})
