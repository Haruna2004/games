import { describe, expect, it, vi } from 'vitest'
import { cleanCountry, countersFor, handleEvent, parseBody, sanitizeEvent } from './events'

const open = { e: 'app_open', platform: 'desktop', display: 'browser', theme: 'light', mode: 'bot' }

describe('parseBody', () => {
  it('accepts a valid batch', () => {
    expect(parseBody(JSON.stringify({ events: [open] }))).toEqual([open])
  })
  it('rejects bad json, shapes and counts', () => {
    expect(parseBody('nope')).toBeNull()
    expect(parseBody('[]')).toBeNull()
    expect(parseBody('{}')).toBeNull()
    expect(parseBody('{"events":[]}')).toBeNull()
    expect(parseBody('{"events":"x"}')).toBeNull()
    expect(parseBody(JSON.stringify({ events: Array(26).fill({ e: 'sort' }) }))).toBeNull()
    expect(parseBody(JSON.stringify({ events: Array(25).fill({ e: 'sort' }) }))).not.toBeNull()
  })
  it('rejects bodies over 4 KB', () => {
    expect(parseBody(JSON.stringify({ events: [{ e: 'sort', pad: 'x'.repeat(5000) }] }))).toBeNull()
    // multi-byte characters count as bytes, not characters
    expect(parseBody(JSON.stringify({ events: [{ e: 'sort', pad: 'é'.repeat(2100) }] }))).toBeNull()
  })
})

describe('sanitizeEvent', () => {
  it('keeps known fields only', () => {
    expect(sanitizeEvent({ ...open, game: 'whot', x: 1 })).toEqual({ ...open, game: 'whot' })
    expect(sanitizeEvent({ e: 'game_end', mode: 'bot', level: 'hard', outcome: 'win', reason: 'empty', moves: 17, durationSec: 93.4 })).toEqual({ e: 'game_end', game: '', mode: 'bot', level: 'hard', outcome: 'win', reason: 'empty', moves: 17, durationSec: 93 })
    expect(sanitizeEvent({ e: 'person', who: 'new' })).toEqual({ e: 'person', game: '', who: 'new' })
    expect(sanitizeEvent({ e: 'person', who: 'Haruna' })).toBeNull()
    expect(sanitizeEvent({ e: 'time', durationSec: 1e9 })?.durationSec).toBe(7200)
  })
  it('drops unknown events and non-objects', () => {
    expect(sanitizeEvent({ e: 'purchase' })).toBeNull()
    expect(sanitizeEvent({ e: 'toString' })).toBeNull()
    expect(sanitizeEvent({ e: '__proto__' })).toBeNull()
    expect(sanitizeEvent({})).toBeNull()
    expect(sanitizeEvent(null)).toBeNull()
    expect(sanitizeEvent('app_open')).toBeNull()
    expect(sanitizeEvent([open])).toBeNull()
  })
  it('ignores unknown props', () => {
    const p = sanitizeEvent({ e: 'sort', mode: 'local', name: 'mossy-fern', clientId: 'abc', room: 'ABCDEF' })
    expect(p).toEqual({ e: 'sort', game: '', mode: 'local' })
    expect(JSON.stringify(p)).not.toMatch(/mossy|abc|ABCDEF/)
  })
  it('drops events with off-enum or missing required strings', () => {
    expect(sanitizeEvent({ ...open, platform: 'windows-phone' })).toBeNull()
    expect(sanitizeEvent({ ...open, theme: undefined })).toBeNull()
    expect(sanitizeEvent({ e: 'game_start', mode: 'nope' })).toBeNull()
    expect(sanitizeEvent({ e: 'game_start' })).toBeNull()
    expect(sanitizeEvent({ e: 'game_end', mode: 'bot', outcome: 'won' })).toBeNull()
    expect(sanitizeEvent({ e: 'install', outcome: 'maybe' })).toBeNull()
    expect(sanitizeEvent({ e: 'update_applied', when: 'now' })).toBeNull()
    expect(sanitizeEvent({ e: 'game_start', mode: 5 })).toBeNull()
  })
  it('only keeps level for bot games', () => {
    expect(sanitizeEvent({ e: 'game_start', mode: 'local', level: 'easy' })?.level).toBeUndefined()
    expect(sanitizeEvent({ e: 'game_start', mode: 'bot', level: 'easy' })?.level).toBe('easy')
    expect(sanitizeEvent({ e: 'game_start', mode: 'bot', level: 'insane' })).toBeNull()
  })
  it('clamps numbers and ignores non-numbers', () => {
    const big = sanitizeEvent({ e: 'game_end', mode: 'local', outcome: 'p1', moves: 9999, durationSec: 1e12 })
    expect([big?.moves, big?.durationSec]).toEqual([300, 86_400])
    const neg = sanitizeEvent({ e: 'game_abandon', mode: 'bot', moves: -5 })
    expect(neg?.moves).toBe(0)
    const nan = sanitizeEvent({ e: 'game_abandon', mode: 'bot', moves: 'lots' })
    expect(nan?.moves).toBeUndefined()
    expect(sanitizeEvent({ e: 'game_abandon', mode: 'bot', moves: Infinity })?.moves).toBeUndefined()
  })
  it('does not take numbers on events that have none', () => {
    expect(sanitizeEvent({ e: 'reaction', moves: 30, durationSec: 5 })).toEqual({ e: 'reaction', game: '' })
  })
  it('validates a setting value against its key', () => {
    expect(sanitizeEvent({ e: 'setting', key: 'theme', value: 'dark' })).toMatchObject({ key: 'theme', value: 'dark' })
    expect(sanitizeEvent({ e: 'setting', key: 'level', value: 'hard' })).toMatchObject({ key: 'level', value: 'hard' })
    expect(sanitizeEvent({ e: 'setting', key: 'sound', value: 'off' })).not.toBeNull()
    expect(sanitizeEvent({ e: 'setting', key: 'sound', value: 'dark' })).toBeNull()
    expect(sanitizeEvent({ e: 'setting', key: 'name', value: 'on' })).toBeNull()
    expect(sanitizeEvent({ e: 'setting', key: 'theme', value: 'mossy-fern' })).toBeNull()
  })
  it('records which game it came from', () => {
    expect(sanitizeEvent({ e: 'rematch', game: 'whot' })?.game).toBe('whot')
    expect(sanitizeEvent({ e: 'rematch', game: 'x' })?.game).toBe('')
  })
})

describe('countersFor', () => {
  const count = (o: object, country?: string) => countersFor(sanitizeEvent(o)!, country)
  it('turns events into daily counts', () => {
    expect(count({ e: 'person', who: 'back' }, 'NG')).toEqual([['person', '', 'back', 1], ['country', '', 'NG', 1]])
    expect(count({ e: 'visit', platform: 'ios', game: 'ludo' })).toEqual([['visit', '', 'ios', 1]])
    expect(count({ e: 'time', durationSec: 61, game: 'ludo' })).toEqual([['time', 'ludo', '', 61]])
    expect(count({ e: 'time' })).toEqual([])
    expect(count({ e: 'game_start', mode: 'solo', game: 'fabricman' })).toEqual([['start', 'fabricman', 'solo', 1]])
    expect(count({ e: 'install', outcome: 'accepted' })).toEqual([['install', '', 'accepted', 1]])
    expect(count({ e: 'room_create', id: 3, text: 'hi' }, 'GB')).toEqual([['room_create', '', '', 1]])
  })
})

describe('cleanCountry', () => {
  it('keeps only 2 uppercase letters', () => {
    expect(cleanCountry('NG')).toBe('NG')
    expect(cleanCountry('ng')).toBe('')
    expect(cleanCountry('T1')).toBe('')
    expect(cleanCountry('USA')).toBe('')
    expect(cleanCountry(undefined)).toBe('')
  })
})

describe('handleEvent', () => {
  const here = 'https://games.example'
  const req = (body: string, headers: Record<string, string> = { origin: here }) => new Request(`${here}/api/event`, { method: 'POST', body, headers })
  const fake = ({ limited = false, broken = false } = {}) => {
    const saved: unknown[][] = []
    const env = {
      EVENT_LIMIT: { limit: async () => ({ success: !limited }) },
      DB: { prepare: () => ({ bind: (...v: unknown[]) => v }), batch: async (rows: unknown[][]) => { if (broken) throw new Error('boom'); saved.push(...rows) } },
    } as unknown as Parameters<typeof handleEvent>[1]
    return { env, saved }
  }
  it('adds up a batch', async () => {
    const { env, saved } = fake()
    const start = { e: 'game_start', mode: 'bot', game: 'whot' }
    const r = Object.assign(req(JSON.stringify({ events: [start, start, { e: 'nope' }, { e: 'person', who: 'new' }] })), { cf: { country: 'NG' } })
    expect((await handleEvent(r, env)).status).toBe(204)
    expect(saved).toEqual([['start', 'whot', 'bot', 2], ['person', '', 'new', 1], ['country', '', 'NG', 1]])
  })
  it('refuses bad payloads, other sites, floods and other methods', async () => {
    const { env, saved } = fake()
    const good = '{"events":[{"e":"sort","mode":"bot"}]}'
    for (const bad of ['garbage', '{"events":[]}', 'x'.repeat(5000)]) expect((await handleEvent(req(bad), env)).status).toBe(400)
    expect((await handleEvent(req(good, { origin: 'https://evil.example' }), env)).status).toBe(400)
    expect((await handleEvent(req(good, {}), env)).status).toBe(400)
    expect((await handleEvent(req(good), fake({ limited: true }).env)).status).toBe(429)
    expect((await handleEvent(new Request(`${here}/api/event`), env)).status).toBe(405)
    expect((await handleEvent(req('{"events":[{"e":"x"}]}'), env)).status).toBe(204)
    expect(saved).toEqual([])
  })
  it('survives a broken database', async () => {
    vi.spyOn(console, 'error').mockImplementationOnce(() => {})
    expect((await handleEvent(req(JSON.stringify({ events: [open] })), fake({ broken: true }).env)).status).toBe(204)
  })
})

describe('matchmaking events', () => {
  it('clamps the wait and drops ids', () => {
    expect(sanitizeEvent({ e: 'match_found', durationSec: 99_999, code: 'ABCDEF', clientId: 'xyz' })).toEqual({ e: 'match_found', game: '', durationSec: 3600 })
  })
})
