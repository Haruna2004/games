// Invite link previews: crawlers don't run JS, so rewrite the Open Graph tags
// of each page on the server when the URL carries a valid ?room=CODE.
import { normalizeCode } from '../kit/shared/rooms'

export const inviteCode = (url: URL): string | null => {
  const room = url.searchParams.get('room')
  return room && room.length <= 32 ? normalizeCode(room) : null
}

const setContent = (value: string) => ({
  element(el: Element) {
    el.setAttribute('content', value)
  },
})

const INVITES: Record<string, { title: string; text: string }> = {
  '/': { title: 'Come play with me', text: 'Tap to join, then we pick a game.' },
  '/whot/': { title: 'Come play Whot', text: 'Tap to join the table.' },
  '/ludo/': { title: 'Come play Ludo', text: 'Tap to join the board.' },
  '/chess/': { title: 'Play me at chess', text: 'Tap to take the other side.' },
  '/scribble/': { title: 'Come play Scribble', text: 'Tap to join, seven letters each.' },
  '/checkers/': { title: 'Play me at checkers', text: 'Tap to take the other side.' },
  '/snakes/': { title: 'Come play Snakes and Ladders', text: 'Tap to join the board.' },
  '/tictactoe/': { title: 'Play me at tic-tac-toe', text: 'Tap to join.' },
  '/dots/': { title: 'Come play Dots and Boxes', text: 'Tap to join the cloth.' },
  '/ayo/': { title: 'Play me at Ayo', text: 'Tap to take the other side.' },
  '/knowme/': { title: 'Do you know me?', text: 'Tap to find out.' },
  '/memory/': { title: 'Come play Memory Match', text: 'Tap to join the table.' },
  '/jigsaw/': { title: 'Come do a jigsaw with me', text: 'Tap to help piece it together.' },
  '/chalk/': { title: 'Come and draw', text: 'One draws in chalk, the rest guess. Tap to join.' },
  '/needle/': { title: 'Sew something with me', text: 'You steer one way, I steer the other. One needle. Tap to join.' },
  '/fabricman/': { title: 'Play me at Fabricman', text: 'Tap to share the hoop.' },
  '/stitchfour/': { title: 'Join my Stitch Four game', text: 'Tap to play four in a row, embroidered.' },
}

/** Link previews need absolute URLs; an invite also gets its own title. */
export function rewriteMeta(res: Response, url: URL, code: string | null): Response {
  const invite = INVITES[url.pathname]
  const out = new HTMLRewriter()
  if (code && invite) {
    out
      .on('meta[property="og:title"], meta[name="twitter:title"]', setContent(invite.title))
      .on('meta[property="og:description"], meta[name="twitter:description"]', setContent(`Room ${code} · ${invite.text}`))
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
