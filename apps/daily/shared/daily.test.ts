import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { isWord, readWords } from '../../scribble/shared/words'
import { TRIES, letters, marks, newDay, resume, rules, shareable, today, wordFor } from './game'
import { ANSWERS } from './words'

const say = (word: string, ...guesses: string[]) => guesses.reduce((s, g) => rules.apply(s, 0, { t: 'guess', word: g }), { ...newDay(3), word })

describe('daily word', () => {
  it('every answer is five letters, in the dictionary, and only there once', () => {
    const file = readFileSync('public/scribble/words-1.bin')
    const g = readWords(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer)
    expect(ANSWERS.filter((w) => w.length !== 5 || !isWord(g, w.toUpperCase()))).toEqual([])
    expect(new Set(ANSWERS).size).toBe(ANSWERS.length)
    expect(ANSWERS.length).toBeGreaterThan(500)
  })
  it('one word a day, by your own clock, and round again after the last', () => {
    expect(today(new Date(2026, 11, 28, 0, 1))).toBe(1)
    expect(today(new Date(2026, 11, 28, 23, 59))).toBe(1)
    expect(today(new Date(2026, 11, 29, 0, 1))).toBe(2)
    expect(wordFor(1)).not.toBe(wordFor(2))
    expect(wordFor(1 + ANSWERS.length)).toBe(wordFor(1))
  })
  it('marks double letters only as often as the word has them', () => {
    expect(marks('LEMON', 'MELON')).toEqual(['near', 'right', 'near', 'right', 'right'])
    expect(marks('ABBEY', 'BABBB')).toEqual(['near', 'near', 'right', 'miss', 'miss'])
    expect(marks('CRANE', 'EERIE')).toEqual(['miss', 'miss', 'near', 'miss', 'right'])
  })
  it('the keyboard keeps the best that is known', () => {
    expect(letters({ word: 'CRANE', guesses: ['EERIE', 'REACH'] })).toEqual({ E: 'right', R: 'near', I: 'miss', A: 'right', C: 'near', H: 'miss' })
  })
  it('ends when it is found, or after six', () => {
    expect(say('CRANE', 'EERIE', 'CRANE').result).toEqual({ winner: 0, reason: 'solved' })
    const lost = say('CRANE', ...Array(TRIES).fill('EERIE'))
    expect(lost.result).toEqual({ winner: null, reason: 'missed' })
    expect(rules.legal(lost, 0, { t: 'guess', word: 'CRANE' })).toBe(false)
  })
  it("picks up today's where you left it, and nothing else", () => {
    const s = rules.apply(newDay(), 0, { t: 'guess', word: 'EERIE' })
    expect(resume(JSON.parse(JSON.stringify(s)))).toEqual(s)
    expect(resume({ ...s, day: s.day - 1 })).toBeNull()
    expect(resume({ ...s, guesses: ['nope'] })).toBeNull()
    expect(resume(null)).toBeNull()
  })
  it('sharing never gives the word away', () => {
    const text = shareable(say('CRANE', 'EERIE', 'CRANE'), 'https://x')
    expect(text).toContain('Daily Word 3, 2/6')
    expect(text).not.toMatch(/CRANE|EERIE/)
  })
})
