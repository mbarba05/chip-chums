# Chip Chums

[![CI](https://github.com/mbarba05/chip-chums/actions/workflows/ci.yml/badge.svg)](https://github.com/mbarba05/chip-chums/actions/workflows/ci.yml)

> A real-time multiplayer cartoon casino party game. Walk around a 3D casino with your friends and play poker, blackjack, roulette and slots using play money.

**[▶ Play now in your browser](https://mbarba05.github.io/chip-chums/)** ·
**[⬇ Download for Windows](https://github.com/mbarba05/chip-chums/releases/latest)**

![Playing Texas Hold'em against an NPC patron](docs/screenshots/holdem.png)

**Status:** all four games are playable. Walk around the 3D casino with friends (online or in a
private lobby), chat and emote, and play **Texas Hold'em, blackjack, roulette and slots** with
friends and AI patrons. Every finished round can be **verified in your browser**. Your chips,
cash and stats are **saved** between visits, and the cashier trades cash for chips. Play in the
browser or the Windows app, even **offline**: the game server runs right in the page. Next up: a
livelier casino with crowds, a bar and TVs. See the [roadmap](#roadmap).

| Blackjack                                                           | Roulette                                                                              | Slots                                                                            |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| ![Blackjack: dealer busts, you win](docs/screenshots/blackjack.png) | ![Roulette: the 3D wheel lands on the server's number](docs/screenshots/roulette.png) | ![Slots: reels stop on the server's strip positions](docs/screenshots/slots.png) |

## Features

- A walkable 3D casino lobby where you see your friends' avatars move in real time
- Walk up to any table and press E to sit down and play
- **Play Online** in public casinos, or create a **Private Lobby** and invite friends with a link
- Texas Hold'em, Blackjack, Roulette and Slots, with friendly and high-limit tables
- Shared timed rounds: everyone at a table plays the same round together
- AI patrons that keep the casino lively without hogging the tables
- **Your own house:** buy one in town, furnish it, keep your cars in its garage and have friends
  round
- Cartoon avatars, chat with speech bubbles, and emotes
- **Saved progress:** chips, cash and stats are kept between visits (no sign-up needed), plus free
  daily chips
- **The cashier:** walk up to the counter and the attendant trades your in-game cash for chips, or
  cashes your chips back out
- Stats and a leaderboard of the richest players (🏆)
- Server-authoritative game logic with provably fair dealing: press **🔍 Verify** after any
  round to check it yourself
- Play in the browser or install the desktop app, online with friends or **offline** with AI
  patrons (the same game server runs inside the page)

| The cashier                                                                | Stats and leaderboard                                                   |
| -------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| ![Trading cash for chips with the attendant](docs/screenshots/cashier.png) | ![Your stats and the richest players](docs/screenshots/leaderboard.png) |

> Chip Chums uses **play money only**. Its chips and cash are in-game currencies: they can never
> be bought with real money or exchanged for it.

## Tech stack

TypeScript · Three.js · Node.js · WebSockets · Zod · SQLite · Electron · Vitest · GitHub Actions

## Development

```bash
npm install
npm run server    # terminal 1: multiplayer server on ws://localhost:8080
npm run client    # terminal 2: game client on http://localhost:5173
npm test          # run all tests
```

Open http://localhost:5173 in two browser windows to play with yourself. Pick a name, then
**Create Private Lobby** in one window and paste the invite code into the other.

| Main menu                                                  | Chat and emotes                                               | Friends in a private lobby                                          |
| ---------------------------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------- |
| ![Main menu with avatar picker](docs/screenshots/menu.png) | ![Speech bubbles and a wave emote](docs/screenshots/chat.png) | ![Two players in a private lobby](docs/screenshots/multiplayer.png) |

With nobody else online, **Play Online** still fills up: AI patrons (teal name tags) wander in
within seconds and will sit down at the poker table with you.

**Controls:** WASD to walk · drag the mouse to look around (up and down too) · scroll to zoom ·
E to sit at a table or talk to the cashier · Esc to stand up · Enter to chat · 1–6 for emotes

See [CONTRIBUTING.md](CONTRIBUTING.md) for all scripts and the commit conventions, and
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how the project is put together, and
[docs/how-it-works/rules-engine.md](docs/how-it-works/rules-engine.md) for the algorithms behind the games, and
[docs/how-it-works/multiplayer-server.md](docs/how-it-works/multiplayer-server.md) for the online server, and
[docs/how-it-works/3d-client.md](docs/how-it-works/3d-client.md) for the 3D client, and
[docs/how-it-works/npc-patrons.md](docs/how-it-works/npc-patrons.md) for the AI patrons, and
[docs/how-it-works/saving-progress.md](docs/how-it-works/saving-progress.md) for accounts and saving, and
[docs/how-it-works/offline-and-desktop.md](docs/how-it-works/offline-and-desktop.md) for offline play and the desktop app, and
[docs/how-it-works/bar-and-drinks.md](docs/how-it-works/bar-and-drinks.md) for the bar, getting drunk and transfer codes, and
[docs/how-it-works/floors-and-stairs.md](docs/how-it-works/floors-and-stairs.md) for the second floor and the stairs, and
[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for hosting.

## Roadmap

Full plan and decision log: [docs/ROADMAP.md](docs/ROADMAP.md).

- [x] Phase 0 — Project foundation (monorepo, tooling, CI)
- [x] Phase 1 — Game rules engine (cards, RNG, poker, blackjack, roulette, slots)
- [x] Phase 2 — Multiplayer server
- [x] Phase 3 — 3D world & client engine
- [x] Phase 4 — Chat & emotes, playable Hold'em, NPC patrons
- [x] Phase 5 — Blackjack, roulette & slots screens, "verify this round"
- [x] Phase 6 — Saved accounts, stats, leaderboard & the cashier
- [x] Phase 7 — Desktop app, offline play & deployment (free server on Cloudflare)
- [ ] Phase 8 — A livelier casino: crowds, a bar with drinks, TVs, a second floor
- [ ] Phase 9 — Craps & horse racing
- [ ] Phase 10 — Polish

## Beyond the core game

Jobs, a small town to explore, deep character customization and more are planned. See [docs/FUTURE.md](docs/FUTURE.md).

## License

[MIT](LICENSE)
