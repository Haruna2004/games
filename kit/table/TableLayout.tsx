// Opponents on top, the board as big as it fits, your things below. On a wide, short screen: side by side.
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'

export interface Size {
  w: number
  h: number
}

/** The board's frame needs this much room, in the same unit as its cells. */
export function TableLayout({ opponents, dock, over, children }: { opponents: ReactNode; dock?: ReactNode; over: ReactNode; children: (s: Size) => ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState<Size | null>(null)
  useLayoutEffect(() => {
    const el = ref.current!
    const measure = () => setSize((s) => (s && s.w === el.clientWidth && s.h === el.clientHeight ? s : { w: el.clientWidth, h: el.clientHeight }))
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return (
    <div className="table tt">
      <div className="tt-opps">{opponents}</div>
      <div className="tt-main" ref={ref}>
        {size && size.w > 0 && size.h > 0 && children(size)}
        {over && <div className="tt-over">{over}</div>}
      </div>
      {dock && <div className="tt-dock">{dock}</div>}
    </div>
  )
}
