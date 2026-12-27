// How counts are worded, in the Telegram report and on the stats page.
export const num = (n: number) => n.toLocaleString('en-GB')
export const time = (s: number) => (s < 3600 ? `${Math.round(s / 60)} min` : s >= 360_000 ? `${num(Math.round(s / 3600))}h` : `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`)
export const MODES: Record<string, string> = { solo: 'solo', bot: 'against the computer', local: 'on one phone', online: 'online' }
export const PLATFORMS: Record<string, string> = { ios: 'iPhone', android: 'Android', desktop: 'Computer', other: 'Other' }
export const country = (code: string) => (code === '??' ? 'Unknown' : (new Intl.DisplayNames('en', { type: 'region', fallback: 'code' }).of(code) ?? code))
