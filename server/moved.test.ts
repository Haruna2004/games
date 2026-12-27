import { expect, it } from 'vitest'
import { moved } from './moved'

const go = (u: string) => moved(new URL(u))
it('sends the old address to the main one, keeping the room code', () => {
  const r = go('https://fabricgames.harunafaruk.com/ludo/?room=K7Q2MX')
  expect([r?.status, r?.headers.get('location')]).toEqual([301, 'https://fabricgames.live/ludo/?room=K7Q2MX'])
  expect(go('https://fabricgames.harunafaruk.com//evil.example')?.headers.get('location')).toBe('https://fabricgames.live//evil.example')
  expect(go('https://fabricgames.harunafaruk.com/sw.js')?.status).toBe(200) // clears the copy kept there
})
it('sends the old name of a game to the new one', () => {
  expect(go('https://fabricgames.live/patchwords/?room=K7Q2MX')?.headers.get('location')).toBe('https://fabricgames.live/scribble/?room=K7Q2MX')
  expect(go('https://fabricgames.harunafaruk.com/patchwords')?.headers.get('location')).toBe('https://fabricgames.live/scribble')
})
it('leaves every other address alone', () => {
  for (const u of ['https://fabricgames.live/', 'https://fabricgames.live/scribble/', 'http://localhost:4173/sw.js']) expect(go(u)).toBeNull()
})
