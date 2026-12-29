import { useEffect, useSyncExternalStore } from 'react'
import { currentLook, onLook, type LookId } from '@look'
import type { ThemePref } from './profile'

type Shade = 'light' | 'dark'
/** Plain light or dark is fabric. */
export type Theme = Shade | `${LookId}-${Shade}`

const mq = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null

function useSystemDark() {
  return useSyncExternalStore(
    (l) => {
      mq?.addEventListener('change', l)
      return () => mq?.removeEventListener('change', l)
    },
    () => mq?.matches ?? false,
  )
}

/** Resolves the preference to a concrete theme and applies it to <html>. */
export function useTheme(pref: ThemePref): Theme {
  const systemDark = useSystemDark()
  const look = useSyncExternalStore(onLook, currentLook)
  const shade: Shade = pref === 'system' ? (systemDark ? 'dark' : 'light') : pref
  useEffect(() => {
    document.documentElement.dataset.theme = shade
    const color = getComputedStyle(document.documentElement).getPropertyValue('--page').trim()
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => color && m.setAttribute('content', color))
  }, [shade, look])
  return look === 'fabric' ? shade : `${look}-${shade}`
}
