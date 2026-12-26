// Canvas colours for both cloths. Keep the CSS twins in src/styles.css in step.
// `C` is live: applyPalette() swaps its values, then everything is redrawn.
export type RGB = readonly [number, number, number]
export type Theme = 'light' | 'dark'

const LIGHT = {
  // shading targets: warm, never pure black or white
  shade: [40, 26, 14] as RGB,
  light: [255, 251, 242] as RGB,
  shadowInk: [62, 44, 24] as RGB,
  /** Multiplier for cast shadows; dark cloth needs them deeper to read. */
  shadowK: 1,
  /** Wash over the cloth inside the hoop (taut cloth reads smoother). */
  taut: 'rgba(255, 252, 244, 0.2)',

  linen: [232, 229, 218] as RGB,
  cord: [112, 86, 60] as RGB, // maze walls
  couch: [214, 190, 140] as RGB, // the tacks holding the cord down
  basting: [201, 65, 59] as RGB, // pen door

  stitch: [96, 132, 104] as RGB, // pellets
  pearl: [240, 234, 222] as RGB, // power buttons
  pearlThread: [201, 65, 59] as RGB,

  hero: [201, 65, 59] as RGB,
  rival: [70, 120, 52] as RGB, // versus: the second player, a moss green no moth wears
  eye: [42, 34, 28] as RGB,

  moths: [
    [64, 84, 146], // chaser: indigo
    [184, 92, 136], // ambusher: rose
    [52, 132, 138], // flanker: teal
    [208, 146, 44], // shy: ochre
  ] as RGB[],
  fright: [138, 150, 178] as RGB,
  flash: [238, 232, 216] as RGB,
  knot: [246, 240, 226] as RGB,
  popup: [64, 84, 146] as RGB,

  wood: [201, 150, 92] as RGB,
  woodLight: [238, 202, 150] as RGB,
  woodDark: [126, 84, 44] as RGB,
  grain: [110, 68, 32] as RGB,
  brass: [196, 156, 78] as RGB,
  brassLight: [250, 228, 166] as RGB,
  brassDark: [116, 84, 30] as RGB,

}

export type Palette = typeof LIGHT

/** Walnut linen: deep warm brown cloth, oatmeal cord, threads lifted a touch so they glow. */
const DARK: Palette = {
  shade: [14, 9, 5],
  light: [255, 244, 226],
  shadowInk: [8, 5, 2],
  shadowK: 1.6,
  taut: 'rgba(255, 226, 190, 0.035)',

  linen: [66, 50, 39],
  cord: [214, 194, 160],
  couch: [150, 98, 64],
  basting: [232, 96, 80],

  stitch: [152, 192, 150],
  pearl: [236, 228, 214],
  pearlThread: [214, 72, 62],

  hero: [220, 76, 64],
  rival: [150, 196, 104],
  eye: [34, 24, 18],

  moths: [
    [118, 140, 214],
    [222, 122, 170],
    [78, 178, 178],
    [232, 172, 66],
  ],
  fright: [150, 160, 192],
  flash: [236, 230, 214],
  knot: [246, 240, 226],
  popup: [236, 214, 168],

  wood: [128, 84, 50],
  woodLight: [176, 124, 80],
  woodDark: [56, 34, 18],
  grain: [42, 24, 10],
  brass: [184, 146, 72],
  brassLight: [240, 214, 150],
  brassDark: [96, 66, 24],

}

export const C: Palette = { ...LIGHT, moths: [...LIGHT.moths] }

export function applyPalette(t: Theme) {
  Object.assign(C, t === 'dark' ? DARK : LIGHT)
}
