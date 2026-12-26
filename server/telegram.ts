// Messages to the owner's Telegram, from the bot named in the secrets.
export interface TelegramEnv {
  TELEGRAM_BOT_TOKEN?: string
  TELEGRAM_CHAT_ID?: string
}

export const escapeHtml = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

/** Sends one HTML message. False (and a log line) if it didn't go, or if there are no secrets. */
export async function tell(env: TelegramEnv, text: string, silent = false): Promise<boolean> {
  const { TELEGRAM_BOT_TOKEN: token, TELEGRAM_CHAT_ID: chat } = env
  if (!token || !chat) return false
  try {
    const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: chat, text, parse_mode: 'HTML', disable_notification: silent, link_preview_options: { is_disabled: true } }),
      signal: AbortSignal.timeout(8000),
    })
    if (!r.ok) console.error('telegram said', r.status, await r.text())
    return r.ok
  } catch (e) {
    console.error('telegram failed', (e as Error).name) // never the address: it holds the token
    return false
  }
}
