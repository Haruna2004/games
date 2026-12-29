// The experimental build: the same games in other materials.
import '@fontsource/bree-serif/latin-400.css'
import '@fontsource-variable/fredoka/index.css'
import '@fontsource/patrick-hand/latin-400.css'
import '@fontsource/barlow-condensed/latin-600.css'
import '@fontsource-variable/comfortaa/index.css'
import './look.css'
import type { SoundName } from '../lib/sound'
import { FONTS, PALETTES } from './palettes'
import { makeSound, RATE, takes } from './sounds'
import type { Look, LookId } from './types'

export type { Look, LookId, Stuff } from './types'
export { PALETTES }

const NAMES: Record<Look, string> = { fabric: 'Fabric', wood: 'Wood', plastic: 'Plastic', paper: 'Paper', metal: 'Metal', water: 'Water' }
const ALL = Object.keys(NAMES) as Look[]
const KEY = 'games:look' // vite.config.ts reads it before first paint

const read = (): Look => {
  try {
    const v = localStorage.getItem(KEY) as Look
    return ALL.includes(v) ? v : 'fabric'
  } catch {
    return 'fabric'
  }
}
let look = read()
const listeners = new Set<() => void>()

export const currentLook = () => look
export function onLook(l: () => void) {
  listeners.add(l)
  return () => void listeners.delete(l)
}

export const lookFont = () => (look === 'fabric' ? 'Lora' : FONTS[look].split(',')[0])

const apply = () => (document.documentElement.dataset.look = look)
if (typeof document !== 'undefined') {
  apply()
  // another tab, or the page coming back from the browser's memory
  const again = () => read() !== look && change(read())
  addEventListener('storage', again)
  addEventListener('pageshow', again)
  addEventListener('pointerdown', ripple, { passive: true })
}

function change(next: Look) {
  look = next
  apply()
  listeners.forEach((l) => l())
}

export async function setLook(next: Look, done?: () => void) {
  if (next === look) return
  try {
    localStorage.setItem(KEY, next)
  } catch {
    // still works for this visit
  }
  // letters on cards are drawn once, so the font has to be there first
  const font = next === 'fabric' ? 'Lora' : FONTS[next].split(',')[0]
  await Promise.race([document.fonts.load(`700 40px ${font}`).catch(() => {}), new Promise((r) => setTimeout(r, 1500))])
  const swap = () => (change(next), done?.())
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  // the new one is laid over the old, inside React's own next paint
  if (!document.startViewTransition || calm) swap()
  else document.startViewTransition(() => (swap(), new Promise<void>((r) => setTimeout(r, 60))))
}

// ---------- sound and touch ----------

const made = new Map<string, AudioBuffer>()
function buffer(c: AudioContext, id: LookId, name: SoundName, take: number) {
  const key = `${id}|${name}|${take}`
  let b = made.get(key)
  if (!b) {
    const data = makeSound(id, name, take)
    b = c.createBuffer(1, data.length, RATE)
    b.getChannelData(0).set(data)
    made.set(key, b)
  }
  return b
}
export const lookSound = (name: SoundName, c: AudioContext) => (look === 'fabric' ? null : buffer(c, look, name, Math.floor(Math.random() * takes(name))))

/** Makes them ahead, one at a time, so the first move isn't late. */
export function warmSounds(c: AudioContext) {
  if (look === 'fabric') return
  const id = look
  const all = (['tap', 'drop', 'tick', 'snip', 'undo', 'react', 'draw', 'lose', 'win'] as SoundName[]).flatMap((n) => Array.from({ length: takes(n) }, (_, t) => [n, t] as const))
  const next = () => {
    const one = all.shift()
    if (!one || look !== id) return
    buffer(c, id, ...one)
    setTimeout(next, 30)
  }
  next()
}

/** How a tap feels, on phones that buzz. */
export function lookBuzz(ms: number): number | number[] {
  if (look === 'wood') return ms + 6
  if (look === 'plastic') return [Math.ceil(ms * 0.5), 18, Math.ceil(ms * 0.5)]
  if (look === 'paper') return Math.max(4, Math.round(ms * 0.45))
  if (look === 'metal') return [ms, 30, 4]
  if (look === 'water') return [4, 22, Math.max(5, Math.round(ms * 0.6)), 26, 3]
  return ms
}

function ripple(e: PointerEvent) {
  if (look !== 'water' || matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const r = document.createElement('i')
  r.className = 'look-ripple'
  r.style.left = `${e.clientX}px`
  r.style.top = `${e.clientY}px`
  r.addEventListener('animationend', () => r.remove())
  // an open box covers the page: the ring goes inside it
  ;([...document.querySelectorAll('dialog[open]')].pop() ?? document.body).append(r)
}

// ---------- choosing ----------

export function lookPicker(big = false): HTMLElement {
  const row = document.createElement('div')
  row.className = `looks${big ? ' is-big' : ''}`
  row.setAttribute('role', 'radiogroup')
  row.setAttribute('aria-label', 'Made of')
  const mark = () => [...row.children].forEach((b) => b.setAttribute('aria-checked', String((b as HTMLElement).dataset.is === look)))
  for (const id of ALL) {
    const b = document.createElement('button')
    b.type = 'button'
    b.className = 'look'
    b.dataset.is = id
    b.setAttribute('role', 'radio')
    b.innerHTML = '<i></i>'
    b.append(NAMES[id])
    b.onclick = () => void setLook(id, mark).then(async () => (await import('../lib/sound')).playSound('drop'))
    row.append(b)
  }
  mark()
  onLook(() => row.isConnected && mark())
  return row
}

const TITLES: Partial<Record<Look, string>> = { wood: 'Wooden Games' }
export const lookTitle = () => TITLES[look] ?? `${NAMES[look]} Games`

const art = import.meta.glob<string>('./art/*.webp', { eager: true, query: '?url', import: 'default' })
export const lookArt = (game: string) => (look === 'fabric' ? null : (art[`./art/look-${look}-${game}.webp`] ?? null))
