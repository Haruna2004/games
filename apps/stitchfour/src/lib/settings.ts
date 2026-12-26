import { createSettings, type GameSettings } from '@kit/lib/settings'

export type { GameOutcome, Mode, ThemePref } from '@kit/lib/settings'
export type Settings = GameSettings

export const { getSettings, updateSettings, useSettings, recordResult } = createSettings('stitchfour:settings', {})
