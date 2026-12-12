# Chip Chums

[![CI](https://github.com/mbarba05/chip-chums/actions/workflows/ci.yml/badge.svg)](https://github.com/mbarba05/chip-chums/actions/workflows/ci.yml)

> A real-time multiplayer cartoon casino party game — play poker, blackjack, roulette and slots with your friends using play money.

![Chip Chums concept art](docs/concept/style-test.png)

**Status:** early development — see the [roadmap](#roadmap).

## Planned features

- Private rooms with shareable join codes
- Texas Hold'em, Blackjack, Roulette and Slots
- Customizable cartoon avatars, emotes and chat
- Server-authoritative game logic with provably fair shuffling
- Play in the browser or install the desktop app

> Chip Chums uses **play money only**. Chips can never be purchased or cashed out.

## Tech stack

TypeScript · PixiJS · Node.js · WebSockets · Zod · SQLite · Electron · Vitest · GitHub Actions

## Development

```bash
npm install
npm test
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for all scripts and the commit conventions, and
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how the project is put together.

## Roadmap

- [x] Phase 0 — Project foundation (monorepo, tooling, CI)
- [ ] Phase 1 — Game rules engine (cards, RNG, poker, blackjack, roulette, slots)
- [ ] Phase 2 — Multiplayer server
- [ ] Phase 3 — Art & client engine
- [ ] Phase 4 — Playable multiplayer Hold'em
- [ ] Phase 5 — More games
- [ ] Phase 6 — Persistence & progression
- [ ] Phase 7 — Desktop app & deployment
- [ ] Phase 8 — Polish

## License

[MIT](LICENSE)
