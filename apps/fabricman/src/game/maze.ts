// The maze. One char per tile:
//   #  wall (drawn as couched cord)     .  stitch (pellet)     o  button (power pellet)
//   -  pen door                         P  inside the pen      space  open floor, nothing to eat
// Row 14 runs off both edges: that's the tunnel.
export const LAYOUT = [
  '#####################',
  '#.........#.........#',
  '#.###.###.#.###.###.#',
  '#o###.###.#.###.###o#',
  '#.###.###.#.###.###.#',
  '#...................#',
  '#.###.#.#####.#.###.#',
  '#.###.#.#####.#.###.#',
  '#.....#...#...#.....#',
  '#####.###.#.###.#####',
  '#####.###.#.###.#####',
  '#####.#       #.#####',
  '#####.# ##-## #.#####',
  '#####.# #PPP# #.#####',
  '     .  #PPP#  .     ',
  '#####.# ##### #.#####',
  '#####.#       #.#####',
  '#####.# ##### #.#####',
  '#.........#.........#',
  '#.###.###.#.###.###.#',
  '#o..#..... .....#..o#',
  '###.#.#.#####.#.#.###',
  '###.#.#.#####.#.#.###',
  '#.....#...#...#.....#',
  '#.###.###.#.###.###.#',
  '#...#...........#...#',
  '###.#.#.#####.#.#.###',
  '#.....#...#...#.....#',
  '#.#######.#.#######.#',
  '#...................#',
  '#####################',
]

export const W = LAYOUT[0].length
export const H = LAYOUT.length

export const T = { Floor: 0, Wall: 1, Door: 2, Pen: 3 } as const
export type T = (typeof T)[keyof typeof T]

export type Dir = 0 | 1 | 2 | 3 // up, left, down, right (also the moths' tie-break order)
export const UP: Dir = 0
export const LEFT: Dir = 1
export const DOWN: Dir = 2
export const RIGHT: Dir = 3
export const DX = [0, -1, 0, 1] as const
export const DY = [-1, 0, 1, 0] as const
export const opposite = (d: Dir) => ((d + 2) % 4) as Dir

export const TUNNEL_ROW = 14
export const DOOR = { x: 10, y: 12 }
export const PEN_EXIT = { x: 10, y: 11 } // the tile just above the door
export const PEN_CENTER = { x: 10, y: 13.5 } // the pen is two rows tall
export const HERO_START = { x: 10, y: 20 }
export const BONUS_SPOT = { x: 10, y: 16 }

/** Tiles where the moths may not turn up (just like the arcade's "no up" zones), above the start and above the pen. */
export const NO_UP = new Set(['9,11', '11,11', '9,20', '11,20'])

export const tiles: T[] = []
export const pellets: { x: number; y: number; power: boolean }[] = []
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const c = LAYOUT[y][x]
    tiles.push(c === '#' ? T.Wall : c === '-' ? T.Door : c === 'P' ? T.Pen : T.Floor)
    if (c === '.' || c === 'o') pellets.push({ x, y, power: c === 'o' })
  }
}

export function tileAt(x: number, y: number): T {
  if (y === TUNNEL_ROW && (x < 0 || x >= W)) return T.Floor
  if (x < 0 || y < 0 || x >= W || y >= H) return T.Wall
  return tiles[y * W + x]
}

export const isWall = (x: number, y: number) => tileAt(x, y) === T.Wall

/** Can the hero walk here? (never the pen or its door) */
export const heroOpen = (x: number, y: number) => tileAt(x, y) === T.Floor

/** Tunnel tiles slow the moths down. */
export const inTunnel = (x: number, y: number) => y === TUNNEL_ROW && (x <= 4 || x >= W - 5)

/** Wrap a column across the tunnel. */
export const wrapX = (x: number) => (x < -1 ? x + W + 2 : x > W ? x - W - 2 : x)
