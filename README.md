# Chip Chums

[![CI](https://github.com/mbarba05/chip-chums/actions/workflows/ci.yml/badge.svg)](https://github.com/mbarba05/chip-chums/actions/workflows/ci.yml)

> A real-time multiplayer cartoon casino party game. Walk around a 3D casino with your friends and play poker, blackjack, roulette and slots using play money.

![Two players in a private Chip Chums lobby](docs/screenshots/multiplayer.png)

**Status:** you can walk around the 3D casino with friends, online or in a private lobby, and
sit at tables. The table games are playable on the server and get their in-game screens in the
next phase. See the [roadmap](#roadmap).

## Planned features

- A walkable 3D casino lobby where you see your friends' avatars move in real time
- Walk up to any table and press E to sit down and play
- **Play Online** in public casinos, or create a **Private Lobby** and invite friends with a link
- Texas Hold'em, Blackjack, Roulette and Slots, with friendly and high-limit tables
- Shared timed rounds: everyone at a table plays the same round together
- AI patrons that keep the casino lively without hogging the tables
- Customizable cartoon avatars, emotes and chat
- Server-authoritative game logic with provably fair shuffling
- Play in the browser or install the desktop app

> Chip Chums uses **play money only**. Chips can never be purchased or cashed out.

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

| Main menu                                                  | Private lobby                                                         |
| ---------------------------------------------------------- | --------------------------------------------------------------------- |
| ![Main menu with avatar picker](docs/screenshots/menu.png) | ![Private lobby with invite code](docs/screenshots/private-lobby.png) |

**Controls:** WASD to walk · drag the mouse to look around (up and down too) · scroll to zoom ·
E to sit at a table · Esc to stand up

See [CONTRIBUTING.md](CONTRIBUTING.md) for all scripts and the commit conventions, and
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how the project is put together, and
[docs/how-it-works/rules-engine.md](docs/how-it-works/rules-engine.md) for the algorithms behind the games, and
[docs/how-it-works/multiplayer-server.md](docs/how-it-works/multiplayer-server.md) for the online server, and
[docs/how-it-works/3d-client.md](docs/how-it-works/3d-client.md) for the 3D client.

## Roadmap

Full plan and decision log: [docs/ROADMAP.md](docs/ROADMAP.md).

- [x] Phase 0 — Project foundation (monorepo, tooling, CI)
- [x] Phase 1 — Game rules engine (cards, RNG, poker, blackjack, roulette, slots)
- [x] Phase 2 — Multiplayer server
- [x] Phase 3 — 3D world & client engine
- [ ] Phase 4 — Multiplayer lobby, NPC patrons & playable table games
- [ ] Phase 5 — More games
- [ ] Phase 6 — Persistence & progression
- [ ] Phase 7 — Desktop app & deployment
- [ ] Phase 8 — Polish

## Beyond the core game

Jobs, a small town to explore, deep character customization and more are planned. See [docs/FUTURE.md](docs/FUTURE.md).

## License

[MIT](LICENSE)
