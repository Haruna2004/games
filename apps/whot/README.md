<div align="center">

# Whot

**The classic card game, embroidered.**

### [▶ Play at whot.harunafaruk.com](https://whot.harunafaruk.com)

<img src="public/og-image.png" alt="Embroidered Whot cards fanned on linen" width="100%" />

</div>

Naija-style Whot on a linen table. Play the computer, pass one phone round, invite friends with a link (2 to 4 players), or find a player online.

## Rules

54 cards, 5 each. Match the top card by shape or number, or go to market. First to finish wins.

| Card | What it does |
|---|---|
| 1 Hold on | Play again |
| 2 Pick two | Next player picks 2, or adds another 2 and passes it on |
| 8 Suspension | Next player misses a turn |
| 14 General market | Everyone else picks 1, you play again |
| 20 Whot | Goes on anything except a pick two. You call the next shape |

**You need a closer.** You can't finish on 1, 2, 8, 14 or 20. Play one last and you go to market.
If the market runs out, lowest count wins. Stars count double.

## Run it

```bash
bun install
bun run dev      # http://localhost:5173
bun run test
bun run deploy   # Cloudflare; change `routes` in wrangler.jsonc first
```

## Code

Vite, React and canvas, with online rooms on Cloudflare Durable Objects. Sister game to [Stitch Four](https://github.com/haruna2004/stitchfour).

- `shared/` rules and online protocol
- `src/` the app and the bots
- `party/` the server. It holds the deck, so players only ever receive their own cards

## Credits

Sounds by [Kenney](https://kenney.nl) (CC0). Fonts: Lora and Inter (OFL).
