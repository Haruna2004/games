# Fabric Games

Cozy games on cloth, at [games.harunafaruk.com](https://games.harunafaruk.com). Whot, Stitch Four and Fabricman. Ludo next.

One site, one Worker, one profile. Friends share one code and move from game to game together.

```
apps/        one page per game, plus the hub (apps/index.html, apps/hub)
kit/         what the games share: profile, sound, groups, matchmaking, sheets, styles
  shared/    code used by both browser and server (games.ts is the list of games)
server/      the Worker: groups, matchmaking, one room type per online game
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
3. Online? Add `server/<game>/room.ts`, use `GroupReporter` for wins, export it from `server/index.ts`, and add the binding plus a new migration in `wrangler.jsonc`.
4. Add invite text in `server/invite.ts`, the page to `run_worker_first`, art in `scripts/art.mjs`, and a patch colour in `apps/hub/hub.css`.
5. Put `icon.svg`, `icon-192.png` and `og-image.png` in `public/<game>/`.
