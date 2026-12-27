import { beforeEach, expect, it, vi } from 'vitest'
import { MAX_WRONG_PER_DAY, handleAdmin, type AdminEnv } from './admin'

let tries = 0
let sessions: string[] = []
let allowed = true
const statement = (sql: string, args: unknown[] = []) => ({
  bind: (...a: unknown[]) => statement(sql, a),
  first: async () => (sql.includes('admin_tries') ? ++tries : sessions.includes(args[0] as string) ? { 1: 1 } : null),
  run: async () => {
    if (sql.startsWith('DELETE FROM admin_sessions WHERE token')) sessions = sessions.filter((s) => s !== args[0])
    if (sql.startsWith('INSERT INTO admin_sessions')) sessions.push(args[0] as string)
    if (sql.startsWith('UPDATE admin_tries')) tries--
  },
  all: async () => ({ results: [] }),
})
const DB = { prepare: vi.fn((sql: string) => statement(sql)), batch: (list: { run(): Promise<void> }[]) => Promise.all(list.map((s) => s.run())) }
const env = (code: string | undefined = 'secret') => ({ DB, ADMIN_LIMIT: { limit: async () => ({ success: allowed }) }, ADMIN_PASSCODE: code }) as unknown as AdminEnv
const call = (path: string, { method = 'GET', cookie = '', origin = 'https://x.y', body = undefined as unknown, code = 'secret' } = {}) =>
  handleAdmin({ method, url: `https://x.y/api/admin/${path}`, headers: new Headers({ cookie, origin }), json: async () => body } as unknown as Request, env(code))
const login = (passcode: unknown, more = {}) => call('login', { method: 'POST', body: { passcode }, ...more })

beforeEach(() => {
  tries = 0
  sessions = []
  allowed = true
})
it('opens with the passcode, until signed out or the passcode changes', async () => {
  expect((await call('stats?days=7')).status).toBe(401)
  const res = await login('secret')
  expect([res.status, tries]).toEqual([204, 0])
  const set = res.headers.get('set-cookie')!
  expect(set).toMatch(/HttpOnly; Secure; SameSite=Strict/)
  const cookie = set.split(';')[0]
  expect(sessions[0]).not.toContain(cookie.slice(6)) // only a hash is stored
  expect((await call('stats?days=7', { cookie })).status).toBe(200)
  expect((await call('stats?days=8', { cookie })).status).toBe(400)
  expect((await call('stats?days=7', { cookie, code: 'other' })).status).toBe(401)
  await call('logout', { method: 'POST', cookie })
  expect((await call('stats?days=7', { cookie })).status).toBe(401)
})
it('stops guessing', async () => {
  for (let i = 0; i < MAX_WRONG_PER_DAY; i++) expect((await login('nope')).status).toBe(401)
  expect((await login('secret')).status).toBe(429)
  tries = 0
  allowed = false
  expect((await login('secret')).status).toBe(429)
})
it('refuses other sites, odd input and a missing secret', async () => {
  expect((await login('secret', { origin: 'https://evil.example' })).status).toBe(400)
  expect((await login(2000)).status).toBe(400)
  expect((await login('', { code: '' })).status).toBe(503)
  expect((await call('nothing')).status).toBe(404)
})
