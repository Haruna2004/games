import { useEffect, useState } from 'react'

const ready = new Set<string>()
/** True once the display font can be drawn on a canvas. */
export function useFont(text = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'): boolean {
  const [on, setOn] = useState(ready.has(text))
  useEffect(() => {
    if (on) return
    const done = () => (ready.add(text), setOn(true))
    document.fonts.load('700 40px Lora', text).then(done, done) // Georgia will do
  }, [])
  return on
}
