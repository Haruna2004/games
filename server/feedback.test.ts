import { describe, expect, it } from 'vitest'
import { FEEDBACK_MAX, parseFeedback } from '../kit/shared/feedback'
import { handleFeedback } from './feedback'

const ok = { kind: 'game', text: 'Ayo please', from: null }

describe('feedback', () => {
  it('tidies what people write', () => {
    expect(parseFeedback({ ...ok, text: '  Ayo \u0000  please\r\n\n\n\nthanks ', from: 'ludo', extra: 1 })).toEqual({ kind: 'game', text: 'Ayo please\n\nthanks', from: 'ludo' })
    expect(parseFeedback({ ...ok, text: 'Ẹ jọ̀ọ́, ayò 👍🏾' })?.text).toBe('Ẹ jọ̀ọ́, ayò 👍🏾')
  })
  it('rejects the rest', () => {
    for (const bad of [null, 'x', {}, { ...ok, kind: 'spam' }, { ...ok, text: ' ' }, { ...ok, text: 5 }, { ...ok, text: 'x'.repeat(FEEDBACK_MAX + 1) }, { ...ok, from: 'nope' }, { kind: 'game', text: 'hey' }]) expect(parseFeedback(bad)).toBeNull()
  })

  const send = (init: RequestInit, { limited = false, full = false } = {}) => {
    const saved: unknown[][] = []
    const env = {
      FEEDBACK_LIMIT: { limit: async () => ({ success: !limited }) },
      DB: { prepare: () => ({ bind: (...v: unknown[]) => ({ run: async () => (full ? { meta: { changes: 0 } } : (saved.push(v), { meta: { changes: 1 } })) }) }) },
    } as unknown as Parameters<typeof handleFeedback>[1]
    return handleFeedback(new Request('https://games.test/api/feedback', init), env).then((r) => [r.status, saved] as const)
  }
  const post = (body: unknown, origin = 'https://games.test'): RequestInit => ({ method: 'POST', body: JSON.stringify(body), headers: { origin } })
  it('saves a good note and nothing about who sent it', async () => {
    const [status, saved] = await send(post(ok))
    expect(status).toBe(204)
    expect(saved).toEqual([['game', null, 'Ayo please', 500]])
  })
  it('turns away other sites, bad notes and floods', async () => {
    expect((await send({ method: 'GET' }))[0]).toBe(405)
    expect((await send(post(ok, 'https://evil.test')))[0]).toBe(400)
    expect((await send(post({ kind: 'game' })))[0]).toBe(400)
    expect((await send(post(ok), { limited: true }))[0]).toBe(429)
    expect((await send(post(ok), { full: true }))[0]).toBe(429)
  })
})
