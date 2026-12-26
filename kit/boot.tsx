// Shared start-up for the React games: styles, updates, analytics and the crash screen.
import { StrictMode, type ComponentType } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/fonts.css'
import './styles/base.css'
import './styles/controls.css'
import { detectDisplay, detectPlatform, initAnalytics, track } from './lib/analytics'
import { setupBeacon } from './lib/beacon'
import { setupPWA } from './lib/pwa'
import type { Mode } from './lib/settings'
import type { OnlineGameId } from './shared/games'
import { CrashBoundary, CrashScreen } from './ui/CrashScreen'

export function boot(game: OnlineGameId, App: ComponentType, mode: Mode) {
  setupPWA()
  setupBeacon()
  initAnalytics(game)
  track('app_open', {
    platform: detectPlatform(),
    display: detectDisplay(),
    theme: document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light',
    mode,
  })

  const rootEl = document.getElementById('root')!
  let crashed = false

  /** Last resort: swap whatever is (or isn't) on screen for the crash screen. */
  const showCrash = (error: unknown) => {
    if (crashed) return
    crashed = true
    createRoot(rootEl).render(<CrashScreen error={error} />)
  }

  // Async errors (a failed sound fetch etc) are just logged. Only a blank page
  // (nothing ever mounted) counts as unrecoverable.
  const onGlobalError = (error: unknown) => {
    console.error('Unhandled:', error)
    setTimeout(() => !crashed && !rootEl.childElementCount && showCrash(error), 600)
  }
  window.addEventListener('error', (e) => onGlobalError(e.error ?? e.message))
  window.addEventListener('unhandledrejection', (e) => onGlobalError(e.reason))

  const root = createRoot(rootEl, {
    // an error the boundary couldn't catch has unmounted the tree
    onUncaughtError: (error) => {
      console.error('Uncaught:', error)
      root.unmount()
      showCrash(error)
    },
  })
  root.render(
    <StrictMode>
      <CrashBoundary>
        <App />
      </CrashBoundary>
    </StrictMode>,
  )
}
