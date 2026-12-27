import { afterEach, expect, it, vi } from 'vitest'
import { RoomChat, reportMessage } from './chat'

const ann = { clientId: 'a', name: 'Ann' }
const bo = { clientId: 'b', name: 'Bo' }
function setup(today = 0) {
  const saved: unknown[][] = []
  const store = new Map<string, unknown>()
  const storage = { get: async (k: string) => store.get(k), put: async (k: string, v: unknown) => void store.set(k, v) } as unknown as DurableObjectStorage
  const DB = { prepare: () => ({ first: async () => today, bind: (...a: unknown[]) => ({ run: async () => saved.push(a) }) }) } as unknown as D1Database
  const make = () => new RoomChat(storage, { DB })
  return { saved, make }
}
afterEach(() => vi.restoreAllMocks())

it('reports what someone really said, even after a nap or once they left', async () => {
  const { saved, make } = setup()
  const chat = make()
  await chat.said(1, bo, 'one')
  await chat.said(0, ann, 'mine')
  await make().said(1, bo, 'two') // the room slept in between
  await make().report('whot', ann, 1, null, 'Bo', 'words')
  expect(saved).toEqual([['whot', 'Bo', 'words', 'one\ntwo']])
})
it('never blames whoever sat down next, a stranger, or yourself', async () => {
  const { saved, make } = setup()
  const chat = make()
  await chat.said(1, bo, 'one')
  await chat.report('whot', ann, 1, { clientId: 'c', name: 'Cy' }, 'Cy', 'name')
  await chat.report('whot', ann, 1, null, 'Nobody', 'words')
  await chat.report('whot', bo, 1, bo, 'Bo', 'words')
  expect(saved).toEqual([['whot', 'Cy', 'name', '']])
})
it('stops at the daily limit', async () => {
  const { saved, make } = setup(200)
  await make().report('whot', ann, 1, bo, 'Bo', 'words')
  expect(saved).toEqual([])
})
it('words it plainly and safely', () => {
  expect(reportMessage({ game: 'whot', name: '<b>', why: 'words', said: ['a&b', 'c'] })).toBe('<b>Player reported</b> in Whot\n&lt;b&gt;: rude messages\n<blockquote>a&amp;b\nc</blockquote>')
})
