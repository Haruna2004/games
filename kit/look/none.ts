// The real site: fabric, and nothing else to choose from.
import type { SoundName } from '../lib/sound'
import type { Palette, Theme } from '../render/palette'
import type { Look } from './types'

export type { Look, LookId, Stuff } from './types'

export const PALETTES: Partial<Record<Theme, Palette>> = {}
export const currentLook = (): Look => 'fabric'
export const onLook = (_: () => void) => () => {}
/** Its lettering, for canvases. */
export const lookFont = () => 'Lora'
export const lookSound = (_: SoundName, __: AudioContext): AudioBuffer | null => null
export const warmSounds = (_: AudioContext) => {}
export const lookBuzz = (ms: number): number | number[] => ms
/** The row of materials to pick from; null when there's no choice. */
export const lookPicker = (_big = false): HTMLElement | null => null
/** The site's name, in this material. */
export const lookTitle = () => 'Fabric Games'
/** The home page's picture of a game, if this look has its own. */
export const lookArt = (_: string): string | null => null
