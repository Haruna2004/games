<div align="center">

# Whot

**The classic card game, embroidered.** (Working title.)

A cozy Naija-style Whot table on linen, inside a wooden hoop.
Play the computer, pass the phone round, invite friends with a link, or find a stranger online.

<img src="public/og-image.png" alt="Embroidered Whot cards fanned over a wooden hoop" width="100%" />

</div>

## Ways to play

- **vs Computer.** One to three opponents, three levels. The bot sees only what a player would see.
- **Online.** Rooms of 2 to 4 with a 6-letter code or link, or *Find a player* for a quick 1 v 1.
- **Pass & play.** 2 to 4 on one device. Cards stay hidden until the next player taps.

## Rules

54 cards, 5 each. Match the top card by shape or number, or go to market. First to finish wins.

| Card | Name | What it does |
|---|---|---|
| 1 | Hold on | Play again |
| 2 | Pick two | Next player picks 2, or passes it on with another 2 (it adds up) |
| 5 | Pick three | Next player picks 3, or passes it on with another 5 |
| 8 | Suspension | Next player misses a turn |
| 14 | General market | Everyone else picks 1, you play again |
| 20 | Whot | Goes on anything except a pick, and you call the next shape |

You can finish on any card. If the market runs out, lowest count wins and stars count double.
All of it lives in [`shared/game.ts`](shared/game.ts).

## How it's built

Same bones as [Stitch Four](https://github.com/haruna2004/stitchfour): Vite, React, Motion, canvas sprites, a PWA, and PartyServer on Cloudflare Durable Objects.

- **Hidden cards stay hidden.** The server holds the deck and sends each player a `View` with only their own hand.
- **Slow or gone.** 45 seconds a turn, then the server goes to market for you. Miss two in a row, or drop off for 60 seconds, and you're out of that game.
- **Hard bot.** It imagines many possible deals of the unseen cards, plays each out, and picks the move that wins most.

```
shared/    rules, online protocol, names
src/
  bot/     computer players (in a worker)
  render/  canvas drawing: cards, hoop, stitches
  ui/      table, sheets, labels
  net/     room + matchmaking clients
party/     Cloudflare Worker: rooms, lobby, rate limits, link previews
```

## Run it

```bash
bun install
bun run dev      # app + local rooms at http://localhost:5173
bun run test
bun run build
bun run deploy   # your Cloudflare account; set `routes` in wrangler.jsonc for a domain
```

## Credits

Sounds by [Kenney](https://kenney.nl) (CC0). Fonts: [Lora](https://fonts.google.com/specimen/Lora) and [Inter](https://rsms.me/inter/) (OFL).
