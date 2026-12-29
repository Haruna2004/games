import type { Palette, Theme } from '../render/palette'
import { css, mix, type RGB } from '../render/thread'
import { STUFF } from './stuff'
import type { LookId } from './types'

interface Spec {
  shade: RGB
  light: RGB
  shadowAlpha: number
  ground: string // what shows between the frame and the squares
  ring: RGB
  seats: Palette['seats']
  felt: RGB
  card: RGB
  ink: RGB
  square: RGB // chess's dark squares
  men: RGB // checkers' dark squares
  pit: RGB // ayo
  frame: RGB
  bolt: RGB
}

const spec = (id: LookId, dark: boolean, font: string, s: Spec): Palette => ({
  look: id, stuff: STUFF[id], font, dark,
  shadeMix: s.shade, lightMix: s.light, shadowInk: s.shade, shadowAlpha: s.shadowAlpha,
  ground: s.ground, holeShade: css(s.shade, dark ? 0.26 : 0.12), rimShadow: css(s.shade, dark ? 0.62 : 0.4),
  ring: s.ring, seats: s.seats, felt: s.felt, card: s.card, ink: s.ink, square: s.square, men: s.men, pit: s.pit,
  wood: s.frame, woodLight: mix(s.frame, s.light, 0.55), woodDark: mix(s.frame, s.shade, 0.6), grain: mix(s.frame, s.shade, 0.7),
  brass: s.bolt, brassLight: mix(s.bolt, s.light, 0.6), brassDark: mix(s.bolt, s.shade, 0.6),
})

export const FONTS: Record<LookId, string> = {
  wood: "'Bree Serif', Georgia, serif",
  plastic: "'Fredoka Variable', 'Trebuchet MS', sans-serif",
  paper: "'Patrick Hand', 'Comic Sans MS', cursive",
  metal: "'Barlow Condensed', 'Arial Narrow', sans-serif",
  water: "'Comfortaa Variable', 'Trebuchet MS', sans-serif",
}

const WOOD: Spec = {
  shade: [44, 22, 8], light: [255, 244, 220], shadowAlpha: 0.4, ground: 'rgba(120, 76, 36, 0.32)',
  ring: [142, 98, 58], seats: [[172, 54, 38], [226, 164, 62], [98, 128, 70], [66, 104, 132]],
  felt: [242, 224, 190], card: [132, 48, 30], ink: [72, 44, 30], square: [164, 112, 68], men: [140, 92, 58], pit: [160, 110, 66],
  frame: [136, 82, 42], bolt: [206, 164, 92],
}
const PLASTIC: Spec = {
  shade: [12, 20, 62], light: [255, 255, 255], shadowAlpha: 0.26, ground: 'rgba(255, 255, 255, 0.72)',
  ring: [132, 156, 190], seats: [[232, 46, 52], [255, 196, 24], [38, 176, 96], [32, 116, 230]],
  felt: [252, 253, 255], card: [228, 38, 78], ink: [44, 48, 74], square: [104, 190, 232], men: [126, 140, 170], pit: [120, 196, 236],
  frame: [34, 108, 220], bolt: [255, 196, 24],
}
const PAPER: Spec = {
  shade: [52, 38, 40], light: [255, 254, 250], shadowAlpha: 0.3, ground: 'rgba(255, 254, 249, 0.75)',
  ring: [132, 126, 134], seats: [[228, 88, 74], [242, 184, 62], [92, 160, 116], [74, 122, 182]],
  felt: [255, 253, 247], card: [204, 62, 80], ink: [62, 60, 74], square: [160, 200, 194], men: [150, 172, 200], pit: [178, 208, 204],
  frame: [200, 162, 112], bolt: [226, 180, 90],
}
const METAL: Spec = {
  shade: [16, 20, 26], light: [255, 255, 255], shadowAlpha: 0.46, ground: 'rgba(60, 68, 78, 0.3)',
  ring: [104, 112, 122], seats: [[196, 84, 56], [222, 176, 72], [66, 146, 116], [66, 112, 178]],
  felt: [224, 228, 232], card: [128, 36, 48], ink: [30, 33, 40], square: [146, 159, 174], men: [104, 114, 126], pit: [132, 142, 154],
  frame: [144, 152, 162], bolt: [204, 164, 90],
}
const WATER: Spec = {
  shade: [4, 44, 84], light: [255, 255, 255], shadowAlpha: 0.26, ground: 'rgba(236, 253, 255, 0.5)',
  ring: [70, 148, 176], seats: [[242, 88, 88], [255, 186, 56], [40, 180, 128], [44, 100, 208]],
  felt: [226, 248, 250], card: [12, 92, 140], ink: [22, 58, 104], square: [72, 172, 198], men: [58, 140, 186], pit: [96, 192, 210],
  frame: [166, 224, 234], bolt: [255, 255, 255],
}

/** Dark is the same room at night: deeper table, the same bright pieces a touch softer. */
const night = (s: Spec, o: Partial<Spec>): Spec => ({ ...s, shadowAlpha: s.shadowAlpha * 1.45, ...o })

export const PALETTES: Partial<Record<Theme, Palette>> = {}
const add = (id: LookId, day: Spec, dark: Spec) => {
  PALETTES[`${id}-light`] = spec(id, false, FONTS[id], day)
  PALETTES[`${id}-dark`] = spec(id, true, FONTS[id], dark)
}
add('wood', WOOD, night(WOOD, { shade: [18, 8, 2], ground: 'rgba(255, 210, 150, 0.08)', ring: [196, 156, 106], felt: [224, 196, 152], square: [128, 80, 46], men: [104, 64, 38], pit: [112, 72, 42], frame: [92, 52, 26], ink: [54, 32, 22] }))
add('plastic', PLASTIC, night(PLASTIC, { shade: [8, 8, 30], ground: 'rgba(255, 255, 255, 0.08)', ring: [128, 134, 190], felt: [232, 234, 246], square: [92, 100, 178], men: [76, 82, 132], pit: [80, 88, 160], frame: [112, 74, 224], ink: [36, 38, 66] }))
add('paper', PAPER, night(PAPER, { shade: [12, 18, 32], ground: 'rgba(255, 255, 255, 0.07)', ring: [176, 186, 204], felt: [240, 234, 220], square: [104, 142, 152], men: [92, 112, 146], pit: [84, 112, 134], frame: [164, 126, 84], ink: [48, 50, 66] }))
add('metal', METAL, night(METAL, { shade: [4, 6, 9], ground: 'rgba(0, 0, 0, 0.28)', ring: [148, 158, 170], felt: [196, 202, 208], square: [104, 116, 130], men: [72, 80, 92], pit: [82, 90, 102], frame: [92, 100, 110], ink: [22, 25, 31] }))
add('water', WATER, night(WATER, { shade: [1, 14, 34], light: [226, 250, 255], ground: 'rgba(150, 230, 255, 0.1)', ring: [118, 190, 214], felt: [196, 232, 238], square: [30, 104, 146], men: [28, 84, 130], pit: [34, 100, 140], frame: [58, 134, 164], ink: [14, 40, 84] }))
