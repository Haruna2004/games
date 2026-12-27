// Old addresses send everyone to the new ones, room codes and all.
export const MAIN = 'https://fabricgames.live'
const OLD_HOST = 'fabricgames.harunafaruk.com'

// Browsers that visited the old address keep a copy of the site there and would never ask us again.
// This replaces that copy's worker with one that clears it and moves on.
const FAREWELL = `self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) await caches.delete(k)
  await self.registration.unregister()
  for (const c of await self.clients.matchAll({ type: 'window' })) c.navigate(c.url)
})()))`

const to = (location: string) => new Response(null, { status: 301, headers: { location, 'cache-control': 'max-age=300' } })

export function moved(url: URL): Response | null {
  // Scribble used to be called Patchwords
  const path = url.pathname.replace(/^\/patchwords(?=\/|$)/, '/scribble')
  if (url.hostname !== OLD_HOST) return path === url.pathname ? null : to(url.origin + path + url.search)
  if (url.pathname === '/sw.js') return new Response(FAREWELL, { headers: { 'content-type': 'text/javascript', 'cache-control': 'no-cache' } })
  return to(MAIN + path + url.search)
}
