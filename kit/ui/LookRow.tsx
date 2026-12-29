import { useEffect, useRef } from 'react'
import { lookPicker } from '@look'

/** What the games are made of. Shows nothing on the real site, where that's always fabric. */
export function LookRow() {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const row = lookPicker()
    if (row) ref.current?.replaceChildren(row)
  }, [])
  return <div ref={ref} />
}
