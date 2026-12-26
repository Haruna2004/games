// Offline + updates. A new version installs in the background and only swaps in
// between games (title or game over), behind a soft fade. Never mid-run.
import { registerSW } from 'virtual:pwa-register'

const CHECK_EVERY = 30 * 60_000

let waiting = false
let isBusy = () => false
let swap: ((reload?: boolean) => Promise<void>) | null = null

export function setupPWA(busy: () => boolean) {
  isBusy = busy
  if (import.meta.env.DEV || !('serviceWorker' in navigator)) return
  try {
    swap = registerSW({
      immediate: true,
      onNeedRefresh() {
        waiting = true
        updateIfIdle()
      },
      onRegisteredSW(_url, reg) {
        if (!reg) return
        let last = Date.now()
        const check = () => {
          if (!navigator.onLine || Date.now() - last < 60_000) return
          last = Date.now()
          reg.update().catch(() => {})
        }
        document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && check())
        setInterval(check, CHECK_EVERY)
      },
    })
  } catch {
    // no service worker: still playable online
  }
}

/** Call whenever the player is between games. */
export function updateIfIdle() {
  if (!waiting || !swap || isBusy()) return
  waiting = false
  document.documentElement.classList.add('fading')
  setTimeout(() => void swap?.(true), 380)
}

// ---------- install ----------

interface InstallEvent extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}
let deferred: InstallEvent | null = null
const listeners = new Set<() => void>()
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault()
  deferred = e as InstallEvent
  listeners.forEach((f) => f())
})
window.addEventListener('appinstalled', () => {
  deferred = null
  listeners.forEach((f) => f())
})

export const onInstallChange = (f: () => void) => listeners.add(f)
export const canInstall = () => deferred !== null
export const isStandalone = () =>
  matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
export const isIOS = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

export async function install() {
  if (!deferred) return false
  await deferred.prompt()
  const { outcome } = await deferred.userChoice
  deferred = null
  listeners.forEach((f) => f())
  return outcome === 'accepted'
}

// ---------- keep the screen awake while playing ----------

let lock: { release(): Promise<void> } | null = null
export async function keepAwake(on: boolean) {
  const wl = (navigator as { wakeLock?: { request(t: 'screen'): Promise<{ release(): Promise<void> }> } }).wakeLock
  try {
    if (on && !lock && wl && document.visibilityState === 'visible') lock = await wl.request('screen')
    if (!on && lock) {
      const l = lock
      lock = null
      await l.release()
    }
  } catch {
    lock = null
  }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') lock = null // the browser drops it on hide
})
