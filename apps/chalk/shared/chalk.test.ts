import { describe, expect, it } from 'vitest'
import { ERASER, almost, mask, plain, rules, type Action, type State } from './game'
import { WORDS } from './words'

const seats = (...on: number[]) => Array.from({ length: 8 }, (_, i) => on.includes(i))
const act = (s: State, seat: number, a: Action) => {
  expect(rules.legal(s, seat, a)).toBe(true)
  return rules.apply(s, seat, a)
}
const drawing = (...on: number[]) => act(rules.newGame(seats(...on), on[0]), on[0], { t: 'choose', i: 1 })

describe('chalk', () => {
  it('has enough words, all short enough', () => {
    expect(new Set(WORDS).size).toBe(WORDS.length)
    expect(WORDS.length).toBeGreaterThan(300)
    for (const w of WORDS) expect(w).toMatch(/^(?=.{3,14}$)[a-z]+( [a-z]+)?$/)
  })

  it('keeps the word from everyone but the one drawing', () => {
    const s = drawing(0, 1, 2)
    const word = s.word!
    expect(rules.view(s, 0).word).toBe(word)
    for (const seat of [1, 2, null]) {
      const v = rules.view(s, seat)
      expect([v.word, v.choices]).toEqual([null, []])
      expect(v.mask.replace(/[ .]/g, '')).toBe('')
      expect(Object.keys(v)).not.toContain('seed')
      expect(Object.keys(v)).not.toContain('used')
    }
    const pick = rules.newGame(seats(0, 1, 2), 0)
    expect([rules.view(pick, 0).choices.length, rules.view(pick, 1).choices.length]).toEqual([3, 0])
  })

  it('first to find it gets most, and the turn ends when all have it', () => {
    let s = drawing(0, 1, 2)
    const word = plain(s.word!)
    s = act(s, 1, { t: 'guess', word: 'zzz' })
    s = act(s, 2, { t: 'guess', word })
    expect([rules.view(s, 2).word, rules.view(s, 1).word]).toEqual([s.word, null])
    expect(rules.view(s, 1).said.at(-1)).toEqual({ seat: 2, word: null })
    expect(rules.legal(s, 2, { t: 'guess', word })).toBe(false) // can't give it away
    s = act(s, 1, { t: 'guess', word })
    expect([s.phase, s.points.slice(0, 3)]).toEqual(['show', [6, 8, 10]])
    expect(rules.timeout(s).turn).toBe(1)
  })

  it('a near miss is told only to whoever made it', () => {
    expect([almost('ballon', 'balloon'), almost('hause', 'house'), almost('huose', 'house'), almost('mouse', 'house'), almost('horse', 'mouse'), almost('cat', 'bat')]).toEqual([false, true, true, true, false, false])
    const s = { ...drawing(0, 1, 2), word: 'house' }
    const t = act(s, 1, { t: 'guess', word: 'mouse' })
    expect(rules.view(t, 1).close?.word).toBe('mouse')
    expect(rules.view(t, 2).close).toBeNull()
    expect(rules.quiet!(s, t, { t: 'guess', word: 'mouse' })).toBe(false)
  })

  it('gives letters away as time runs out, never the whole word', () => {
    for (const w of WORDS) for (let step = 0; step < 3; step++) {
      const m = mask(w, step, 12345)
      expect(m).toHaveLength(w.length)
      expect([...m].every((c, i) => c === '.' || c === w[i])).toBe(true)
      expect(m.split('.').length - 1).toBeGreaterThan(plain(w).length / 2 - 0.1)
    }
    let s = drawing(0, 1, 2)
    for (const phase of ['draw', 'draw', 'show', 'pick']) expect((s = rules.timeout(s)).phase).toBe(phase)
  })

  it('watchers end up with the same drawing as the room', () => {
    let s = drawing(0, 1, 2)
    let v = rules.view(s, 1)
    const steps: Action[] = [{ t: 'line', c: 1, w: 1, p: [1, 1, 5, 5] }, { t: 'more', p: [9, 9] }, { t: 'line', c: ERASER, w: 2, p: [4, 4] }, { t: 'undo' }, { t: 'line', c: 3, w: 0, p: [7, 7] }]
    for (const a of steps) {
      s = act(s, 0, a)
      v = rules.follow!(v, 0, a)
    }
    expect([v.ink, v.wipes]).toEqual([s.ink, s.wipes])
    expect(s.ink).toEqual([{ c: 1, w: 1, p: [1, 1, 5, 5, 9, 9] }, { c: 3, w: 0, p: [7, 7] }])
    expect(rules.legal(s, 1, steps[0])).toBe(false)
  })

  it('refuses anything odd from the wire', () => {
    for (const a of [null, {}, { t: 'line', c: 9, w: 0, p: [1, 1] }, { t: 'line', c: 1, w: 0, p: [1] }, { t: 'more', p: [1, 1001] }, { t: 'more', p: Array(122).fill(1) }, { t: 'guess', word: 'Hi!' }, { t: 'choose', i: 3 }]) expect(rules.parse(a)).toBeNull()
  })

  it('goes round twice with three, once with five, and ends with a winner', () => {
    for (const [on, turns] of [[[0, 1, 2], 6], [[0, 2, 3, 5, 7], 5]] as const) {
      let s = rules.newGame(seats(...on), on[1])
      let n = 0
      while (!s.result && n < 99) {
        if (s.phase === 'pick') n++
        s = rules.timeout(s)
        if (s.phase === 'draw' && s.step === 0 && s.turn !== on[0]) s = rules.apply(s, on[0], { t: 'guess', word: plain(s.word!) })
      }
      expect([n, s.result]).toEqual([turns, { winner: on[0], reason: 'count' }])
      expect(new Set(s.used).size).toBe(turns * 3)
    }
  })

  it('people come and go', () => {
    let s = drawing(0, 1, 2)
    s = rules.join!(s, 4)
    expect([s.active[4], s.queue.at(-1)]).toEqual([true, 4])
    s = rules.dropOut(s, 0, 'forfeit') // the one drawing: straight to the next
    expect([s.phase, s.turn, s.queue.includes(0)]).toEqual(['pick', 1, false])
    s = act(s, 1, { t: 'choose', i: 0 })
    s = act(s, 2, { t: 'guess', word: plain(s.word!) })
    s = rules.dropOut(s, 4, 'forfeit') // the only one still guessing
    expect(s.phase).toBe('show')
    s = rules.dropOut(s, 2, 'forfeit')
    expect(s.result).toEqual({ winner: 1, reason: 'forfeit' })
  })
})
