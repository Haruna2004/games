// Quick messages in a room: remembers the last few, so a report can say what was really sent.
import { REPORT_REASONS, type ReportReason } from '../kit/shared/chat'
import { GAMES, type OnlineGameId } from '../kit/shared/games'
import { stampVoice, voiceSeconds } from '../kit/shared/voice'
import { escapeHtml, tell, type TelegramEnv } from './telegram'

const KEEP = 30
const MAX_PER_DAY = 200 // everyone together: a flood can't fill the database
const MAX_PINGS_PER_DAY = 30

interface Person {
  clientId: string
  name: string
}
interface Said {
  seat: number
  who: string // clientId: never leaves the room
  name: string
  text: string
}
export type Report = { game: OnlineGameId; name: string; why: ReportReason; said: string[] }

export function reportMessage({ game, name, why, said }: Report): string {
  const quote = said.length ? `\n<blockquote>${said.map(escapeHtml).join('\n')}</blockquote>` : ''
  return `<b>Player reported</b> in ${GAMES[game].name}\n${escapeHtml(name)}: ${REPORT_REASONS[why].toLowerCase()}${quote}`
}

export class RoomChat {
  private storage: DurableObjectStorage
  private env: TelegramEnv & { DB: D1Database }
  private log: Said[] | null = null

  constructor(storage: DurableObjectStorage, env: TelegramEnv & { DB: D1Database }) {
    this.storage = storage
    this.env = env
  }

  private async load() {
    return (this.log ??= (await this.storage.get<Said[]>('said')) ?? [])
  }

  async said(seat: number, by: Person, text: string) {
    const log = await this.load()
    log.push({ seat, who: by.clientId, name: by.name, text })
    this.log = log.slice(-KEEP)
    await this.storage.put('said', this.log)
  }

  /** A clip to pass on to the others, or null. It isn't kept, only that there was one. */
  async voice(seat: number, by: Person, raw: ArrayBuffer | ArrayBufferView) {
    const clip = stampVoice(raw, seat)
    if (clip) await this.said(seat, by, `(voice note, ${voiceSeconds(clip.length)}s)`)
    return clip
  }

  /** `name` is who the reporter saw in that seat: they may have left since, or someone else sat down. */
  async report(game: OnlineGameId, by: Person, seat: number, owner: Person | null, name: string, why: ReportReason) {
    const log = await this.load()
    const who = owner?.name === name ? owner.clientId : log.findLast((s) => s.seat === seat && s.name === name)?.who
    if (!who || who === by.clientId) return
    const report: Report = { game, name, why, said: log.filter((s) => s.who === who).map((s) => s.text).slice(-10) }
    try {
      const today = (await this.env.DB.prepare("SELECT count(*) AS n FROM player_reports WHERE at > datetime('now', '-1 day')").first<number>('n')) ?? 0
      if (today >= MAX_PER_DAY) return
      await this.env.DB.prepare('INSERT INTO player_reports (game, name, why, said) VALUES (?1, ?2, ?3, ?4)').bind(game, name, why, report.said.join('\n')).run()
      if (today < MAX_PINGS_PER_DAY) await tell(this.env, reportMessage(report))
    } catch (e) {
      console.error('report failed', (e as Error).message)
    }
  }
}
