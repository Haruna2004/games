import { expect, it } from 'vitest'
import { parseFeedback } from '../kit/shared/feedback'
import { passNote } from './lab'

const URL_ = 'https://experimental.games.harunafaruk.com/api/feedback'
const post = (body: unknown, origin = 'https://experimental.games.harunafaruk.com') => new Request(URL_, { method: 'POST', headers: { origin }, body: JSON.stringify(body) })

it('passes a note to the main site, marked and still valid', async () => {
  const got: Request[] = []
  const main = { fetch: async (u: string, i: RequestInit) => (got.push(new Request(u, i)), new Response(null, { status: 204 })) } as unknown as Fetcher
  expect((await passNote(post({ kind: 'idea', text: 'x'.repeat(500), from: 'ludo' }), main)).status).toBe(204)
  expect(got[0].headers.get('origin')).toBe(new URL(got[0].url).origin)
  const note = parseFeedback(await got[0].json())
  expect(note?.text.startsWith('Experimental: xxx')).toBe(true)
  expect(note?.from).toBe('ludo')
  expect((await passNote(post({ kind: 'idea', text: 'hello', from: null }, 'https://evil.example'), main)).status).toBe(400)
  expect((await passNote(post('nope'), main)).status).toBe(400)
  expect(got).toHaveLength(1)
})
