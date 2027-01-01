import { expect, it } from 'vitest'
import { REACTIONS } from './table'
import { TEXT_MAX, cleanPhrase, cleanQuick, firstEmoji, isEmoji, quickOf, readMs } from './chat'

it('keeps real text in any language, one short line', () => {
  expect(cleanPhrase('  Abeg \n play!  ')).toBe('Abeg play!')
  expect(cleanPhrase('Ẹ káàárọ̀ o 😂')).toBe('Ẹ káàárọ̀ o 😂')
  expect(cleanPhrase('x'.repeat(60))).toHaveLength(24)
  expect([...cleanPhrase('😂'.repeat(40))]).toHaveLength(24)
})
it('drops what can’t be seen', () => {
  expect(cleanPhrase('\u202Eolleh\u200B\u0007')).toBe('olleh')
  expect(cleanPhrase('\u200D\u200D')).toBe('')
  expect(cleanPhrase('   ')).toBe('')
  expect(cleanPhrase('a' + '\u0301'.repeat(30))).toBe('a\u0301\u0301')
})
it('knows an emoji', () => {
  for (const e of ['😂', '❤️', '👍🏾', '🇳🇬', '👨‍👩‍👧']) expect([isEmoji(e), firstEmoji(`hi ${e}🔥`)]).toEqual([true, e])
  for (const t of ['hi', '😂😂', '1', '']) expect(isEmoji(t)).toBe(false)
  expect(firstEmoji('hi')).toBe('')
})
it('tidies a set', () => {
  expect(cleanQuick({ phrases: ['Hi', ' Hi ', '', 'Yo'], emojis: ['🔥🔥', '🔥', 'no', '❤️'] })).toEqual({ phrases: ['Hi', 'Yo'], emojis: ['🔥', '❤️'] })
  expect(quickOf(REACTIONS).emojis).toHaveLength(5)
})

it('a typed message can be longer, and stays up longer', () => {
  expect(cleanPhrase('x'.repeat(200), TEXT_MAX)).toHaveLength(TEXT_MAX)
  expect(readMs('Hurry up')).toBe(2200)
  expect(readMs('x'.repeat(TEXT_MAX))).toBeGreaterThan(5000)
})
