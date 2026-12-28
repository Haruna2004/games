# Fabric Games

Cozy games on cloth, at [fabricgames.live](https://fabricgames.live). Whot, Stitch Four, Ludo, Chess, Scribble, Checkers, Snakes and Ladders, Tic-tac-toe, Fabricman, Dots and Boxes, Ayo, Do You Know Me and Memory Match, Daily Word, Jigsaw, Solitaire, Colour by Stitch, Untangle, Chalk, Stitch Together.

One site, one Worker, one profile. Friends share one code and move from game to game together.
`fabricgames.harunafaruk.com` redirects there. To change the main address: `routes` in `wrangler.jsonc`, `server/moved.ts`, then the links in `apps/*/index.html`.

```
apps/        one page per game, plus the hub (apps/index.html, apps/hub)
kit/         what the games share: profile, sound, groups, matchmaking, sheets, styles
  shared/    code used by both browser and server (games.ts is the list of games)
  table/     the whole screen for turn-based games: modes, labels, sheets, results
server/      the Worker: groups, matchmaking, one room type per online game
  table/     one room for every game built on kit/table
  fabricman/ real-time 1v1: runs the maze 60 times a second, sends 20 updates a second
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
node scripts/words.mjs   # repacks the Scribble word list (new list = new file number in shared/words.ts)
bun run feedback # what players asked for (add a number for more)
bun run stats    # visits, people and games so far this period
bun run deploy   # test, build, ship to Cloudflare
```

## How groups work

- A group is a 6-letter code. The same code is the room code in every game.
- `server/group.ts` knows who is here, what's being played, and wins across games. It never sees cards or moves.
- Someone picks a game, the group says `go`, and every page opens `/<game>/?room=CODE`.
- No switching mid-round. A game with too few seats is blocked.
- A group with a friend or a name in it is kept for 90 days after its last use, and listed under "Your groups" on the hub (the list is on the device; `/api/groups` says who's there now, to members only).
- Leaving a game or "Leave for now" keeps your place and wins. "Leave for good" doesn't.
- Whoever has been in it longest can remove someone. That gives the group a new code: members follow, old links stop working.
- Matched strangers never join a group.

## Feedback

"Ask for a game" on the front page and "Send feedback" in every menu open the same box (`kit/ui/feedback.ts`).
Notes go to the `games-feedback` D1 database: what they wrote, which game, and when. Never who.
Five a minute per person, 500 a day in total. Read them with `bun run feedback`, or in the Cloudflare dashboard. There's no web page for it.
New notes also go to a Telegram bot, up to 50 a day. The secrets are `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID`; change one with `bunx wrangler secret put <name>`.
To try it locally, make the table once: `bunx wrangler d1 migrations apply games-feedback --local --persist-to apps/.wrangler/state`.

## Quick messages

Online table games have quick phrases and emojis (`kit/ui/ChatSheet.tsx`). Players can write their own: saved on their device, used in every game. There's no word filter; `kit/shared/chat.ts` only keeps them short and visible.
Anyone can report a player. The room itself adds the last messages that player sent there (`server/chat.ts`), saves the report in D1 and tells Telegram, up to 30 a day. `bun run feedback` lists them too. The reporter stops seeing that player's messages.

Voice notes are up to 10 seconds, sent straight through the room and never stored (`kit/shared/voice.ts`, 6 KB a second in a plain format every browser can play). Friends' notes play by themselves; a matched stranger's waits for a tap. Anyone can be muted, by name, for as long as the tab is open.

## Another device

No accounts. The hub's menu gives a code (`server/handoff.ts`) that copies what this browser keeps to another one. It works once, for ten minutes, then the copy is deleted. New per-device keys must be added to `kit/shared/handoff.ts`.

## Deploying

`bun run deploy`, never `wrangler deploy` alone: it first copies the live site's older files into the new build (`scripts/keep-assets.mjs`), so people with an old page open don't lose them. Pages also reload themselves if a file won't load.

Browsers keep files under `/assets/` for good (`public/_headers`), so a miss there must never be kept: the Worker answers those with `no-store`.

## Usage counts

Pages send anonymous events (`kit/lib/analytics.ts`), and `server/events.ts` adds them up per day in D1. No ids, names or room codes are sent or kept: each device notes for itself whether it has been counted. Nothing counts until someone taps, scrolls or presses a key, which leaves out most bots; automated browsers are skipped.
Every three full days (UTC) a report goes to Telegram at 07:00 UTC, with growth against the three days before (`server/report.ts`). See it any time with `bun run stats`, or `bun run stats 1` for the last finished one.

`/admin/stats` shows the same counts on a page, for anyone with the passcode (`server/admin.ts`, `apps/admin/`). The passcode is the secret `ADMIN_PASSCODE`; changing it with `bunx wrangler secret put ADMIN_PASSCODE` signs every device out. After 30 wrong tries in a day nobody new can sign in until the next one (UTC). Locally, put `ADMIN_PASSCODE=…` in `.dev.vars` before building.

## Add a game

1. Add it to `kit/shared/games.ts`.
2. Make `apps/<game>/index.html` and `src/main.tsx` (call `boot`). Add the page to `vite.config.ts`.
3. Turn-based? Write the rules as a `Rules` object (`kit/shared/table.ts`) and a `TableDef` (`kit/table/def.ts`). You get the computer, pass & play, online, groups and matchmaking for free. Tic-tac-toe is the smallest example. `alone` lets it be played with nobody else (Memory Match), `friendsOnly` drops the computer and strangers (Do You Know Me).
   The kit also has a die (`table/Die.tsx`), an 8 x 8 board with drag and tap (`table/Squares.tsx`) and draw/resign buttons.
   Add the room class to `server/table/rooms.ts`, export it from `server/index.ts`, and add it to `TABLE_PARTIES`, `server/lobby.ts`, `server/env.d.ts` and `wrangler.jsonc` (binding plus a new migration).
4. Add invite text in `server/invite.ts`, the page to `run_worker_first`, art in `scripts/art.mjs`, and a patch colour in `apps/hub/hub.css`.
5. Put `icon.svg`, `icon-192.png` and `og-image.png` in `public/<game>/`.

## Word list

Scribble uses the npm package `word-list` (MIT), about 270,000 English words, British and American spellings. It isn't an official tournament list.
