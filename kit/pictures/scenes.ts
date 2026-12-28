// Pictures made of simple shapes in a 100 by 100 box. scripts/pictures.mjs embroiders them for the jigsaw,
// and squares them up into patterns for Colour by Stitch.
export type RGB3 = readonly [number, number, number]
/** Colour, svg path, and a width if it's a line rather than a shape. */
export type Layer = readonly [string, string, number?]
export interface Scene {
  name: string
  colours: Record<string, RGB3>
  layers: Layer[]
}

const dot = (x: number, y: number, r: number, ry = r) => `M${x - r} ${y}a${r} ${ry} 0 1 0 ${r * 2} 0a${r} ${ry} 0 1 0 ${-r * 2} 0Z`
const box = (x: number, y: number, w: number, h: number) => `M${x} ${y}h${w}v${h}h${-w}Z`
const cloud = (x: number, y: number, s = 1) => dot(x, y, 6 * s) + dot(x + 8 * s, y - 3 * s, 8 * s) + dot(x + 17 * s, y, 6 * s) + `M${x} ${y}v${6 * s}h${17 * s}v${-6 * s}Z` // drawn the same way round as the dots, or it cuts holes in them
const flower = (x: number, y: number, r: number, n = 5) => Array.from({ length: n }, (_, i) => dot(x + Math.cos((i / n) * 6.283 - 1.57) * r, y + Math.sin((i / n) * 6.283 - 1.57) * r, r * 0.72)).join('')
const ALL = box(0, 0, 100, 100)

const C = {
  cream: [246, 234, 208], white: [250, 246, 238], sky: [150, 192, 208], pale: [196, 220, 222], navy: [44, 58, 92], blue: [74, 118, 168],
  teal: [44, 134, 138], green: [96, 142, 84], leaf: [60, 104, 66], lime: [158, 178, 92], gold: [230, 172, 52], sun: [246, 206, 96],
  orange: [222, 124, 52], red: [198, 62, 58], wine: [130, 34, 58], pink: [220, 134, 152], purple: [126, 92, 150], brown: [122, 80, 50],
  tan: [198, 154, 108], grey: [138, 140, 146], black: [48, 40, 42], plum: [86, 56, 96],
} as const satisfies Record<string, RGB3>
type Tone = keyof typeof C

const scene = (name: string, layers: (readonly [Tone, string, number?])[]): Scene => ({
  name,
  layers,
  colours: Object.fromEntries([...new Set(layers.map((l) => l[0]))].map((t) => [t, C[t]])),
})

export const SCENES = {
  hills: scene('Sunny hills', [
    ['sky', ALL], ['sun', dot(78, 20, 11)], ['white', cloud(14, 20) + cloud(46, 12, 0.7)],
    ['lime', 'M0 56Q22 36 48 52T100 44V100H0Z'], ['green', 'M0 70Q30 50 62 64T100 60V100H0Z'],
    ['leaf', 'M0 90Q34 74 70 84T100 80V100H0Z'],
    ['tan', 'M46 100Q58 84 46 74Q40 68 50 62L55 63Q48 69 55 75Q66 86 60 100Z'],
    ['cream', box(62, 46, 20, 17)], ['red', 'M58 48L72 34L86 48Z'], ['brown', box(69, 53, 6, 10)], ['gold', box(64, 50, 4, 5) + box(77, 50, 4, 5)],
    ['brown', box(19, 56, 4, 14) + box(33, 60, 3, 12)], ['leaf', dot(21, 48, 10, 12) + dot(34.5, 54, 7, 9)],
    ['pink', flower(16, 86, 3) + flower(80, 91, 3) + flower(34, 93, 2.6)], ['sun', dot(16, 86, 1.8) + dot(80, 91, 1.8) + dot(34, 93, 1.6)],
  ]),
  balloon: scene('Up in the air', [
    ['pale', ALL], ['white', cloud(4, 34) + cloud(66, 22, 1.1) + cloud(62, 72, 0.9)],
    ['green', 'M0 88Q26 76 52 86T100 82V100H0Z'],
    ['red', 'M50 8C26 8 18 28 24 42C29 54 40 60 43 68H57C60 60 71 54 76 42C82 28 74 8 50 8Z'],
    ['gold', 'M50 8C38 8 32 26 35 42C37 54 45 60 46 68H54C55 60 63 54 65 42C68 26 62 8 50 8Z'],
    ['teal', 'M50 8C45 8 43 26 44 42C45 54 49 60 49 68H51C51 60 55 54 56 42C57 26 55 8 50 8Z'],
    ['brown', 'M44 68L46 78M56 68L54 78', 1.4], ['tan', box(44, 77, 12, 10)], ['brown', box(43, 77, 14, 3)],
    ['navy', 'M12 58Q16 53 20 57Q24 53 28 58Q23 56 20 60Q17 56 12 58ZM78 50Q81 46 84 49Q87 46 90 50Q86 49 84 52Q82 49 78 50Z'],
  ]),
  danfo: scene('Danfo', [
    ['sky', ALL], ['white', cloud(68, 14, 0.8) + cloud(4, 10, 0.6)],
    ['pink', box(2, 26, 22, 44)], ['cream', box(24, 18, 26, 52)], ['teal', box(50, 30, 20, 40)], ['orange', box(70, 22, 28, 48)],
    ['navy', [6, 14].map((x) => box(x, 32, 5, 7) + box(x, 44, 5, 7)).join('') + [28, 40].map((x) => box(x, 24, 6, 7) + box(x, 36, 6, 7)).join('') + [54, 62].map((x) => box(x, 36, 4, 6)).join('') + [75, 87].map((x) => box(x, 28, 6, 7) + box(x, 40, 6, 7)).join('')],
    ['grey', box(0, 70, 100, 30)], ['white', box(6, 91, 14, 3) + box(32, 91, 14, 3) + box(58, 91, 14, 3) + box(84, 91, 14, 3)],
    ['sun', 'M14 82V56Q14 48 22 48H72Q78 48 81 54L87 65Q90 67 90 72V82Z'], ['black', box(14, 68, 76, 2.2) + box(14, 73, 76, 2.2)],
    ['pale', box(19, 53, 13, 11) + box(35, 53, 13, 11) + box(51, 53, 13, 11) + 'M67 53H73Q76 53 77 56L81 64H67Z'],
    ['black', dot(30, 82, 8) + dot(74, 82, 8)], ['cream', dot(30, 82, 3.4) + dot(74, 82, 3.4)], ['red', box(86, 74, 5, 4)],
  ]),
  sea: scene('Under the sea', [
    ['teal', ALL], ['sky', 'M0 0H100V16Q88 22 75 16T50 16T25 16T0 16Z'], ['tan', 'M0 88Q24 78 50 86T100 82V100H0Z'],
    ['green', 'M10 92Q4 78 12 68T10 48Q20 58 17 70T17 92ZM88 90Q82 76 89 66T88 46Q97 56 94 68T95 90Z'],
    ['red', 'M26 90V74M26 82L19 74M26 80L33 71M72 90V78M72 86L66 79M72 84L79 76', 3.4],
    ['orange', 'M22 42C32 26 54 26 64 42L76 32V54L64 44C54 60 32 58 22 42Z'], ['white', 'M40 31Q46 43 40 54L46 54Q52 43 46 31Z'], ['black', dot(31, 40, 2.2)],
    ['gold', 'M82 68C76 60 64 60 58 68L51 62V75L58 69C64 77 76 77 82 68Z'], ['black', dot(75, 67, 1.6)],
    ['pink', 'M42 72a9 8 0 0 1 18 0Z'], ['pink', 'M44 72Q41 78 45 84M51 72Q48 79 52 85M57 72Q55 78 59 83', 1.6],
    ['white', dot(18, 30, 2.6) + dot(23, 23, 1.8) + dot(84, 40, 2.6) + dot(80, 30, 1.8) + dot(50, 22, 1.8)],
  ]),
  vase: scene('Flowers', [
    ['cream', ALL], ['pale', box(0, 0, 100, 10) + box(0, 20, 100, 10) + box(0, 40, 100, 10) + box(0, 60, 100, 10)], ['brown', box(0, 78, 100, 22)], ['tan', box(0, 78, 100, 4)],
    ['leaf', 'M50 60Q48 40 50 26M48 60Q36 46 28 38M52 60Q66 48 72 36M50 60Q40 52 24 58M52 58Q66 58 80 58', 2.2],
    ['green', 'M40 52Q28 48 30 38Q42 42 40 52ZM60 52Q72 50 72 42Q60 42 60 52ZM46 44Q36 36 42 28Q50 34 46 44Z'],
    ['red', flower(50, 22, 8, 6)], ['sun', dot(50, 22, 4.6)], ['pink', flower(26, 34, 7, 5)], ['wine', dot(26, 34, 4)], ['purple', flower(75, 32, 7, 6)], ['gold', dot(75, 32, 4)],
    ['orange', flower(21, 58, 5.4, 5) + flower(82, 58, 5.4, 5)], ['wine', dot(21, 58, 3) + dot(82, 58, 3)],
    ['blue', 'M36 56H64Q62 62 66 70Q72 88 58 92H42Q28 88 34 70Q38 62 36 56Z'], ['white', 'M33 72H67L68 77H32ZM36 58H64V60H36Z'], ['sun', dot(40, 84, 2) + dot(50, 84, 2) + dot(60, 84, 2)],
  ]),
  cat: scene('Cat on a cushion', [
    ['plum', ALL], ['purple', [0, 20, 40, 60, 80].map((x) => box(x, 0, 8, 74)).join('')], ['brown', box(0, 74, 100, 26)],
    ['navy', box(60, 8, 32, 34)], ['cream', dot(82, 18, 5)], ['tan', 'M58 6H94V44H58ZM61 9V41H91V9ZM74.5 9H77.5V41H74.5ZM61 24H91V26.500H61Z'],
    ['red', 'M10 78Q8 70 18 70H82Q92 70 90 78Q94 92 82 92H18Q6 92 10 78Z'], ['gold', dot(14, 91, 3.4) + dot(86, 91, 3.4) + dot(14, 72, 3.4) + dot(86, 72, 3.4)],
    ['orange', 'M28 78Q24 52 42 46H52Q72 50 72 78Z'], ['orange', 'M70 76Q88 74 82 58', 6],
    ['orange', dot(40, 38, 16, 14) + 'M26 34L25 16L38 26ZM54 34L55 16L42 26Z'], ['cream', dot(40, 44, 7.500, 5) + 'M38 56Q46 56 46 78H34Q32 60 38 56Z'],
    ['black', dot(34, 36, 2.2) + dot(46, 36, 2.2) + 'M38 41H42L40 43.500Z'], ['wine', 'M52 52L62 54M54 60L66 62M54 68L68 69M33 25V30M40 24V29M47 25V30', 2.2],
  ]),
  boat: scene('Evening sail', [
    ['orange', ALL], ['gold', box(0, 24, 100, 40)], ['sun', dot(50, 54, 17)], ['pink', box(0, 0, 100, 10)], ['wine', cloud(8, 22, 0.9) + cloud(68, 16, 1.1)],
    ['navy', 'M0 60H100V100H0Z'], ['blue', 'M0 68Q12 64 25 68T50 68T75 68T100 68V76Q88 72 75 76T50 76T25 76T0 76ZM0 86Q12 82 25 86T50 86T75 86T100 86V93Q88 89 75 93T50 93T25 93T0 93Z'],
    ['sun', box(40, 63, 20, 2.400) + box(36, 79, 26, 2.4)],
    ['brown', 'M49 16V66', 2.4], ['white', 'M51 18Q78 38 76 60H51Z'], ['red', 'M47 24Q28 42 28 60H47Z'], ['red', box(51, 44, 24.500, 4)],
    ['brown', 'M22 64H82Q78 78 68 78H34Q26 76 22 64Z'], ['cream', box(25, 67, 54, 2.6)],
  ]),
  elephant: scene('Elephant walk', [
    ['sun', ALL], ['orange', dot(76, 24, 12)], ['tan', 'M0 60Q30 48 60 58T100 54V100H0Z'], ['green', 'M0 84Q30 76 60 82T100 80V100H0Z'],
    ['brown', 'M13 78V44', 4], ['leaf', 'M0 40Q0 24 14 26Q30 22 32 38Q24 46 14 44Q2 48 0 40Z'],
    ['grey', 'M26 84V54Q28 38 48 38H60Q82 38 82 58V84H70V70H46V84H38Z'], ['grey', dot(66, 44, 15, 14)],
    ['grey', 'M78 46Q92 52 88 72Q87 78 92 77', 6], ['pink', dot(58, 46, 8, 11)], ['black', dot(74, 41, 1.9)], ['white', 'M76 54Q84 60 86 54L80 50Z'],
    ['wine', 'M36 39H56L58 62H34Z'], ['gold', box(34.5, 58, 23.500, 3) + dot(46, 48, 4)], ['grey', 'M27 56Q18 60 20 70', 2.4], ['pink', flower(16, 90, 3) + flower(66, 92, 3) + flower(90, 90, 3)],
  ]),
  owl: scene('Night owl', [
    ['navy', ALL], ['sun', dot(24, 22, 12)], ['navy', dot(30, 18, 10.5)], ['white', dot(50, 10, 1.4) + dot(84, 16, 1.6) + dot(70, 28, 1.3) + dot(10, 50, 1.4) + dot(90, 44, 1.4) + dot(8, 8, 1.3) + dot(20, 66, 1.4)],
    ['leaf', 'M0 100V84Q20 72 44 84T100 76V100Z'], ['brown', 'M0 76Q40 70 100 74V81Q50 77 0 83Z'],
    ['green', 'M8 74Q2 62 12 58Q20 66 8 74ZM88 73Q82 60 92 56Q100 64 88 73ZM82 82Q88 92 78 94Q72 86 82 82Z'],
    ['brown', 'M32 72Q26 40 34 30L36 20L46 27H58L68 20L70 30Q78 40 72 72Q52 80 32 72Z'], ['tan', 'M40 72Q36 50 52 48Q68 50 64 72Q52 77 40 72Z'],
    ['cream', dot(43, 37, 9) + dot(61, 37, 9)], ['gold', dot(43, 37, 5.6) + dot(61, 37, 5.6)], ['black', dot(43, 37, 3) + dot(61, 37, 3)], ['orange', 'M49 42H55L52 49Z'],
    ['wine', 'M32 46Q22 60 33 70Q40 58 32 46ZM72 46Q82 60 71 70Q64 58 72 46Z'], ['orange', 'M44 73V79M48 74V80M56 74V80M60 73V79', 2],
    ['brown', 'M46 56Q49 59 52 56Q55 59 58 56M44 63Q48 66 52 63Q56 66 60 63', 1.6],
  ]),
  fruit: scene('Fruit bowl', [
    ['pale', ALL], ['white', [0, 20, 40, 60, 80].map((x, i) => [0, 20, 40, 60].map((y, k) => ((i + k) % 2 ? box(x, y, 20, 20) : '')).join('')).join('')], ['wine', box(0, 74, 100, 26)], ['pink', box(0, 78, 100, 2) + box(0, 94, 100, 2)],
    ['gold', 'M20 46Q24 22 50 20Q54 20 53 24Q36 30 34 52Z'], ['green', dot(70, 32, 11, 13)], ['lime', 'M66 14L70 22L76 13L72 24H67Z'], ['orange', dot(52, 42, 14)], ['red', dot(76, 46, 13)], ['purple', dot(27, 50, 6) + dot(36, 48, 6) + dot(32, 57, 6) + dot(22, 58, 6) + dot(41, 56, 6)],
    ['leaf', 'M52 30Q56 22 64 25Q60 32 52 30ZM76 35Q82 28 88 33Q83 38 76 35Z'], ['brown', 'M52 32V28M76 36V31', 1.8],
    ['blue', 'M10 58H90Q88 86 64 88H36Q12 86 10 58Z'], ['cream', 'M11 63H89L88 68H12Z'], ['sun', dot(26, 76, 2.8) + dot(38, 78, 2.8) + dot(50, 79, 2.8) + dot(62, 78, 2.8) + dot(74, 76, 2.8)],
  ]),
} satisfies Record<string, Scene>

export type SceneId = keyof typeof SCENES
export const SCENE_IDS = Object.keys(SCENES) as SceneId[]
