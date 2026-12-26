# Fabric Games

Cozy games on cloth, at [games.harunafaruk.com](https://games.harunafaruk.com). Whot, Stitch Four, Ludo, Chess, Patchwords and Fabricman.

One site, one Worker, one profile. Friends share one code and move from game to game together.

```
apps/        one page per game, plus the hub (apps/index.html, apps/hub)
kit/         what the games share: profile, sound, groups, matchmaking, sheets, styles
  shared/    code used by both browser and server (games.ts is the list of games)
  table/     the whole screen for turn-based games: modes, labels, sheets, results
server/      the Worker: groups, matchmaking, one room type per online game
  table/     one room for every game built on kit/table
public/      sounds, linen, icons, hub art
```

## Run

```
bun install
bun run dev      # http://localhost:5173
bun run test     # rules, rooms, limits
bun run lint
bun run e2e      # real browsers; needs Playwright, and `bun run build && bun run preview` first
bun run art      # redraws hub art and icons from the games' own renderers
node scripts/words.mjs   # repacks the Patchwords word list (new list = new file number in shared/words.ts)
bun run deploy   # test, build, ship to Cloudflare
```

## How groups work

- A group is a 6-letter code. The same code is the room code in every game.
- `server/group.ts` knows who is here, what's being played, and wins across games. It never sees cards or moves.
- Someone picks a game, the group says `go`, and every page opens `/<game>/?room=CODE`.
- No switching mid-round. A game with too few seats is blocked.
- Matched strangers never join a group.

## Add a game

1. Add it to `kit/shared/games.ts`.
2. Make `apps/<game>/index.html` and `src/main.tsx` (call `boot`). Add the page to `vite.config.ts`.
3. Turn-based? Write the rules as a `Rules` object (`kit/shared/table.ts`) and a `TableDef` (`kit/table/def.ts`). You get the computer, pass & play, online, groups and matchmaking for free. Ludo is the smallest example.
   Add the room class to `server/table/rooms.ts`, export it from `server/index.ts`, and add it to `TABLE_PARTIES`, `server/lobby.ts`, `server/env.d.ts` and `wrangler.jsonc` (binding plus a new migration).
4. Add invite text in `server/invite.ts`, the page to `run_worker_first`, art in `scripts/art.mjs`, and a patch colour in `apps/hub/hub.css`.
5. Put `icon.svg`, `icon-192.png` and `og-image.png` in `public/<game>/`.

## Word list

Patchwords uses the npm package `word-list` (MIT), about 270,000 English words, British and American spellings. It isn't an official tournament list.
