import { createSettings, type GameSettings } from '@kit/lib/settings'

export type { GameOutcome, Mode, ThemePref } from '@kit/lib/settings'

interface Extra {
  players: { bot: number; local: number } // seats at the table, you included
}
export type Settings = GameSettings<Extra>

export const { getSettings, updateSettings, useSettings, recordResult } = createSettings<Extra>('whot:settings', { players: { bot: 2, local: 2 } })
