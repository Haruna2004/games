# Fabricman plan

Maze chase, embroidered. Mobile-first PWA, light linen + walnut dark mode, shares Stitch Four's look (linen, wooden hoop, thread rendering, Lora + Inter, sage/red) but every line is written for this game.

## Decided
- Name Fabricman, domain fabricman.harunafaruk.com, repo haruna2004/fabricman
- Vite + TypeScript, no framework (the game is canvas; UI is small DOM)
- Cloudflare Workers static assets, `wrangler deploy`
- Original maze and characters; genre-standard core rules (see README)
- Enemies are moths. Hero is a red satin disc. Pellets are cross-stitches, power pellets are pearl buttons
- Controls: swipe only (D-pad removed to make room for a tall 21x31 board), keyboard on desktop
- Onboarding: swipe demo on the first run, one-time contextual tips, How to play card (tips can be reset)
- No analytics for now
- Difficulty: Relaxed (default) and Classic. Relaxed = faster hero, slower moths, slow ramp, later pen releases, smaller catch box
- Dark mode: walnut linen (deep warm brown), System/Light/Dark in the menu
- Sound synthesised in Web Audio, haptics via vibrate (Android)

## Ideas for later
- Stats (games, best level), small patch achievements
- Intermission scene between some levels
- More mazes (one per few levels)
- Pick a hoop colour / thread palette
