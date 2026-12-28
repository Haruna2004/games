// The same word list Scribble uses. Without it (first visit, offline) any five letters will do.
import { WORDS_URL, isWord, readWords, type Words } from '../../scribble/shared/words'

let words: Words | null = null
export const load = () => fetch(WORDS_URL).then(async (r) => r.ok && (words = readWords(await r.arrayBuffer())), () => null)
export const known = (word: string) => !words || isWord(words, word)
