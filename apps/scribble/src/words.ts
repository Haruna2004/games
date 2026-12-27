// Loads the dictionary once, on the page and in the computer player's worker alike.
import { WORDS_URL, readWords, type Words } from '../shared/words'
import { setWords } from '../shared/game'

let loading: Promise<Words> | null = null
export function loadWords(): Promise<Words> {
  return (loading ??= fetch(WORDS_URL)
    .then(async (res) => {
      if (!res.ok) throw new Error(`Word list: ${res.status}`)
      const g = readWords(await res.arrayBuffer())
      setWords(g)
      return g
    })
    .catch((e) => {
      loading = null // try again next time
      throw e
    }))
}
