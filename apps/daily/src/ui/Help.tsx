import { TRIES } from '../../shared/game'
import { stats } from '../stats'

export function Help() {
  const { played, best, counts } = stats.get()
  const won = counts.reduce((a, b) => a + b, 0)
  return (
    <>
      <ul className="rules">
        <li>Find the five-letter word in {TRIES} tries.</li>
        <li>Green: right letter, right place.</li>
        <li>Gold: the letter is in the word, somewhere else.</li>
        <li>Grey: not in the word.</li>
        <li>Everyone gets the same word. A new one comes at midnight.</li>
      </ul>
      {played > 0 && (
        <p className="sheet-text">
          You've found {won} of {played}. Most days in a row: {best}.
        </p>
      )}
    </>
  )
}
