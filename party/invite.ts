// Invite link previews: crawlers don't run JS, so rewrite the Open Graph tags
// of index.html on the server when the URL carries a valid ?room=CODE.
import { normalizeCode } from '../shared/protocol'

export const inviteCode = (url: URL): string | null => {
  const room = url.searchParams.get('room')
  return room && room.length <= 32 ? normalizeCode(room) : null
}

const setContent = (value: string) => ({
  element(el: Element) {
    el.setAttribute('content', value)
  },
})

/** Link previews need absolute URLs; an invite also gets its own title. */
export function rewriteMeta(res: Response, url: URL, code: string | null): Response {
  const title = 'Come play Whot'
  const description = `Room ${code} · Tap to play join the table.`
  const out = new HTMLRewriter()
  if (code) {
    out
      .on('meta[property="og:title"], meta[name="twitter:title"]', setContent(title))
      .on('meta[property="og:description"], meta[name="twitter:description"]', setContent(description))
  }
  return out
    .on('meta[property="og:url"]', setContent(url.href))
    .on('meta[property="og:image"], meta[name="twitter:image"]', {
      element(el) {
        const src = el.getAttribute('content')
        if (src) el.setAttribute('content', new URL(src, url.origin).href)
      },
    })
    .transform(res)
}
