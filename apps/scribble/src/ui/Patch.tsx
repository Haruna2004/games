import { memo } from 'react'
import { BLANK, points } from '../../shared/game'

/** A letter patch. Sized by its box's font-size. */
export const Patch = memo(function Patch({ l, blank }: { l: string; blank?: boolean }) {
  const empty = l === BLANK
  return (
    <span className={`patch-tile${blank ? ' is-blank' : ''}`} aria-hidden>
      <b>{empty ? '' : l}</b>
      {!blank && !empty && <i>{points({ l })}</i>}
    </span>
  )
})
