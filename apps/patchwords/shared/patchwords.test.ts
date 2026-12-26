import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'
import { allPlays, chooseMove } from '../src/bot/search'
import { CELLS, CENTRE, LETTERS, N, SQUARES, read, rules, setWords, type Placed, type State, type Tile } from './game'
import { isWord, readWords, type Words } from './words'

let g: Words
beforeAll(() => {
  const b = readFileSync(new URL('../../../public/patchwords/words-1.bin', import.meta.url))
  g = readWords(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer)
  setWords(g)
})

const row = (word: string, i: number, step = 1): Placed[] => [...word].map((l, k) => ({ i: i + k * step, l }))
const blankBoard = (): (Tile | null)[] => Array(CELLS).fill(null)
const start = (rack: string[], over: Partial<State> = {}): State => ({ ...rules.newGame([true, true, false, false], 0), racks: [rack, [...'AEIOUST'], [], []], ...over })

describe('dictionary', () => {
  it('knows words and non-words, both spellings', () => {
    for (const w of ['COLOUR', 'COLOR', 'QI', 'ZA', 'AA', 'QUIZZIFY']) expect(isWord(g, w), w).toBe(true)
    for (const w of ['ZORP', 'COLOU', 'Q', 'XQ', '']) expect(isWord(g, w), w).toBe(false)
  })
})

describe('patchwords', () => {
  it('has 100 letters and a mirrored board', () => {
    expect(Object.values(LETTERS).reduce((n, [, c]) => n + c, 0)).toBe(100)
    const count = (k: string) => SQUARES.filter((s) => s === k).length
    expect([count('tw'), count('dw'), count('tl'), count('dl')]).toEqual([8, 17, 12, 24])
  })
  it('scores the first word, doubled on the centre', () => {
    const play = read(blankBoard(), row('HORN', CENTRE - 3))
    expect(play).toMatchObject({ words: ['HORN'], score: 14 })
  })
  it('scores crossing words, bonus squares once, and blanks as nothing', () => {
    const s = start([...'FARMXYZ'])
    let t = rules.apply(s, 0, { t: 'place', tiles: row('FARM', CENTRE - 1) })
    expect(t.scores[0]).toBe(18)
    expect(t.racks[0]).toHaveLength(7)
    expect(t.board[CENTRE]).toEqual({ l: 'A' })
    // S on the end of FARM (H8..K8 -> L8) going down with a blank I
    const l8 = CENTRE + 3
    t = { ...t, racks: [t.racks[0], [...'S?TAAAA'], [], []] }
    const play = read(t.board, [{ i: l8, l: 'S' }, { i: l8 + N, l: 'I', blank: true }, { i: l8 + 2 * N, l: 'T' }])
    expect(play).toMatchObject({ words: ['SIT', 'FARMS'] })
  })
  it('gives 50 for all seven', () => {
    expect(read(blankBoard(), row('PAINTER', CENTRE))).toMatchObject({ score: 50 + 2 * (3 + 1 + 1 + 1 + 2 + 1 + 1) })
  })
  it('explains what is wrong', () => {
    const b = blankBoard()
    expect(read(b, row('CAT', 0))).toMatch(/centre/)
    row('CAT', CENTRE).forEach(({ i, l }) => (b[i] = { l }))
    expect(read(b, row('DOG', 0))).toMatch(/Join/)
    expect(read(b, [{ i: 0, l: 'A' }, { i: 16, l: 'B' }])).toMatch(/one line/)
    expect(read(b, [{ i: 97, l: 'A' }, { i: 99, l: 'B' }])).toMatch(/gaps/)
  })
  it('refuses made-up words, letters you do not have, and early nonsense', () => {
    const s = start([...'ZORPXYZ'])
    expect(rules.legal(s, 0, { t: 'place', tiles: row('ZORP', CENTRE) })).toBe(false)
    expect(rules.legal(s, 0, { t: 'place', tiles: row('CAT', CENTRE) })).toBe(false)
    expect(rules.legal(s, 1, { t: 'pass' })).toBe(false)
    for (const bad of [null, {}, { t: 'place', tiles: [] }, { t: 'place', tiles: [{ i: 225, l: 'A' }] }, { t: 'place', tiles: [null] }, { t: 'swap', letters: ['a'] }]) expect(rules.parse(bad)).toBeNull()
  })
  it('never shows another rack or the bag', () => {
    const v = rules.view(start([...'ABCDEFG']), 1)
    expect(v.rack.join('')).toBe('AEIOUST')
    expect(JSON.stringify(v)).not.toContain('racks')
    expect(typeof v.bag).toBe('number')
  })
  it('ends after everyone passes twice, taking off what is left', () => {
    let s = start([...'QZAAAAA'])
    for (let i = 0; i < 4; i++) s = rules.apply(s, s.turn, { t: 'pass' })
    expect(s.scores.slice(0, 2)).toEqual([-25, -7])
    expect(s.result).toEqual({ winner: 1, reason: 'count' })
  })
  it('gives leftovers to whoever goes out', () => {
    const s = rules.apply(start([...'CAT'], { bag: [] }), 0, { t: 'place', tiles: row('CAT', CENTRE) })
    expect(s.result).toEqual({ winner: 0, reason: 'empty' })
    expect(s.final).toEqual([7, -7, 0, 0])
  })
})

describe('patchwords computer', () => {
  it('every play it finds is legal, scored right, and found once', () => {
    let s = rules.newGame([true, true, false, false], 0)
    for (let turn = 0; turn < 8 && !s.result; turn++) {
      const seen = new Set<string>()
      for (const p of allPlays(g, s.board, s.racks[s.turn])) {
        const r = read(s.board, p.tiles)
        if (typeof r === 'string' || r.score !== p.score || !r.words.every((w) => isWord(g, w))) throw new Error(JSON.stringify([p, r]))
        if (p.tiles.length > 1) {
          const k = JSON.stringify(p.tiles)
          expect(seen.has(k), k).toBe(false)
          seen.add(k)
        }
      }
      s = rules.apply(s, s.turn, chooseMove(g, rules.view(s, s.turn), 'hard'))
    }
  })
  it('misses nothing: agrees with trying every spot by hand', () => {
    const s = rules.apply(start([...'FARMXYZ']), 0, { t: 'place', tiles: row('FARM', CENTRE - 1) })
    const rack = [...'STE']
    const found = new Set(allPlays(g, s.board, rack).map((p) => p.tiles.map((t) => t.i + t.l).sort().join()))
    const slow = new Set<string>()
    const orders = [1, 2, 3].flatMap((n) => {
      const go = (left: string[], got: string[]): string[][] => (got.length === n ? [got] : left.flatMap((l, k) => go(left.filter((_, j) => j !== k), [...got, l])))
      return go(rack, [])
    })
    for (const step of [1, N])
      for (let i = 0; i < CELLS; i++)
        for (const o of orders) {
          const tiles: Placed[] = []
          let p = i
          for (const l of o) {
            while (p < CELLS && s.board[p]) p += step
            tiles.push({ i: p, l })
            p += step
          }
          if (tiles.some((t) => t.i >= CELLS)) continue
          const r = read(s.board, tiles)
          if (typeof r !== 'string' && r.words.every((w) => isWord(g, w))) slow.add(tiles.map((t) => t.i + t.l).sort().join())
        }
    expect([...slow].filter((k) => !found.has(k))).toEqual([])
    expect([...found].filter((k) => !slow.has(k))).toEqual([])
  })
  it('plays whole games, and hard beats easy', () => {
    let hard = 0
    for (let n = 0; n < 6; n++) {
      let s = rules.newGame([true, true, false, false], n % 2)
      while (!s.result) {
        const a = chooseMove(g, rules.view(s, s.turn), s.turn === 0 ? 'hard' : 'easy')
        expect(rules.legal(s, s.turn, a)).toBe(true)
        s = rules.apply(s, s.turn, a)
      }
      hard += Number(s.result.winner === 0)
    }
    expect(hard).toBeGreaterThanOrEqual(5)
  }, 30_000)
})
