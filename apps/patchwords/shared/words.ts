// The dictionary, packed as a word graph (built by scripts/words.mjs).
// Each number is one letter: bits 0-4 letter, 5 last sibling, 6 ends a word, 7+ where the next letters start (0 = none).
export type Words = Uint32Array

export const WORDS_URL = '/patchwords/words-1.bin' // new list, new number: it's cached for good

export const ROOT = 1
export const code = (letter: string) => letter.charCodeAt(0) - 65

export function readWords(buf: ArrayBuffer): Words {
  const g = new Uint32Array(buf)
  if (g[0] !== g.length) throw new Error('Word list is damaged')
  return g
}

/** The entry for `letter` among the siblings starting at `node`, or 0. */
export function step(g: Words, node: number, letter: number): number {
  if (!node) return 0
  for (let i = node; ; i++) {
    const e = g[i]
    if ((e & 31) === letter) return e
    if (e & 32) return 0
  }
}

export function isWord(g: Words, word: string): boolean {
  let node = ROOT
  let e = 0
  for (const ch of word) {
    e = step(g, node, code(ch))
    if (!e) return false
    node = e >>> 7
  }
  return (e & 64) !== 0
}
