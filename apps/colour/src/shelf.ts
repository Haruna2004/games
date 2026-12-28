import { kept } from '@kit/lib/kept'
import type { SceneId } from '@kit/pictures/scenes'
import { pack, unpack, type State } from '../shared/game'

/** How far every picture is, packed. */
const shelf = kept('colour', {} as Partial<Record<SceneId, string>>)
export const sewnOf = (pic: SceneId) => unpack(shelf.get()[pic])

let waiting: State | null = null
let timer: ReturnType<typeof setTimeout> | undefined
export function flush() {
  clearTimeout(timer)
  timer = undefined
  if (waiting?.pic) shelf.set({ [waiting.pic]: pack(waiting.sewn) })
  waiting = null
}
/** Written down now and then, not on every stitch. */
export function keep(s: State) {
  waiting = s
  timer ??= setTimeout(flush, 800)
}
window.addEventListener('pagehide', flush)
