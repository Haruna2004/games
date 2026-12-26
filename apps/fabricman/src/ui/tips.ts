// First-time help: a swipe demo on the first run, then short tips the first time
// each thing happens. Each tip shows once; "Show tips again" brings them back.
import { saveSettings, settings } from '../lib/settings'

export type TipId = 'goal' | 'button' | 'combo' | 'blink' | 'bonus' | 'tunnel' | 'clear' | 'extra'

const TEXT: Record<TipId, string> = {
  goal: 'Eat every stitch to clear the hoop.',
  button: 'The moths are timid now. Catch them for points!',
  combo: 'Catch more on the same button and the points double.',
  blink: 'Blinking moths are about to turn back. Get clear!',
  bonus: 'A bonus appeared under the pen. Grab it!',
  tunnel: 'Moths slow down in the side tunnels. Use them to get away.',
  clear: 'Hoop cleared! The moths get a little faster each level.',
  extra: 'Extra life at 10,000 points.',
}

const SHOW_MS = 3600

export class Tips {
  private queue: TipId[] = []
  private el: HTMLDivElement
  private hint: HTMLDivElement
  private busy = false
  private hintOn = false
  private hintSince = 0

  constructor(host: HTMLElement) {
    this.el = document.createElement('div')
    this.el.className = 'tip'
    this.el.setAttribute('role', 'status')
    this.el.hidden = true
    this.hint = document.createElement('div')
    this.hint.className = 'swipe-hint'
    this.hint.hidden = true
    host.append(this.el, this.hint)
  }

  private seen(id: string) {
    return settings().tips.includes(id)
  }

  private mark(id: string) {
    if (!this.seen(id)) saveSettings({ tips: [...settings().tips, id] })
  }

  /** A run began: on the very first one, demo the swipe. */
  runStarted(touch: boolean) {
    if (this.seen('swipe')) return
    this.hint.innerHTML = touch
      ? '<div class="finger"><span></span></div><p>Swipe anywhere to move</p>'
      : '<div class="keys"><kbd>←</kbd><kbd>↑</kbd><kbd>↓</kbd><kbd>→</kbd></div><p>Use the arrow keys to move</p>'
    this.hint.hidden = false
    this.hintOn = true
    this.hintSince = performance.now()
  }

  /** The player steered: they've got it. */
  swiped() {
    if (!this.hintOn) return
    this.hintOn = false
    this.hint.hidden = true
    this.mark('swipe')
  }

  /** Called every frame during play. */
  playing() {
    if (this.hintOn && performance.now() - this.hintSince > 12_000) this.swiped()
    if (!this.hintOn && this.seen('swipe')) this.show('goal')
  }

  show(id: TipId) {
    if (this.seen(id) || this.queue.includes(id)) return
    this.mark(id)
    this.queue.push(id)
    this.next()
  }

  reset() {
    saveSettings({ tips: [] })
  }

  private next() {
    if (this.busy) return
    const id = this.queue.shift()
    if (!id) return
    this.busy = true
    this.el.textContent = TEXT[id]
    this.el.hidden = false
    this.el.classList.remove('out')
    setTimeout(() => this.el.classList.add('out'), SHOW_MS - 300)
    setTimeout(() => {
      this.el.hidden = true
      this.busy = false
      setTimeout(() => this.next(), 300)
    }, SHOW_MS)
  }
}
