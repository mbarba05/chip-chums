# Architecture

Chip Chums is a TypeScript monorepo with three packages and, later, a desktop wrapper.

```
chip-chums/
├─ packages/shared/   Pure game rules + network protocol (no I/O, fully unit tested)
├─ packages/server/   Authoritative WebSocket game server
├─ packages/client/   Three.js 3D game client (browser)
└─ apps/desktop/      Electron wrapper → installable desktop app   (Phase 7)
```

## Core principle: the server is the authority

```
 Client A ──"bet 50"──▶ ┌──────────────┐ ──state──▶ Client A
 Client B ──"fold"────▶ │    Server    │ ──state──▶ Client B
                        │ validates +  │
                        │ applies rules│
                        └──────────────┘
```

Clients never decide outcomes. They only send **intents** (fold, call, raise 50, hit, spin).
The server validates each intent against the current game state, applies it using the rules
in `shared`, and broadcasts the new state. A modified client can't deal itself aces or give
itself chips, because it never holds that power.

Each player only receives the information they are allowed to see. Opponents' hole cards are
stripped out of the state before it is sent.

## How players connect: online and private lobbies

The game server is hosted online, so players never run it or type addresses. From the main menu:

| Mode              | How it works                                                                                                                                                                      |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Play Online**   | Matchmaking drops you into a public casino with other players. Each casino instance holds up to ~24 players; when one fills, the server opens another automatically.              |
| **Private Lobby** | Create your own casino instance and invite friends with an **invite link**. Later this also works through a friends list or Steam invites. A short join code is kept as a backup. |

Under the hood both modes use the same pieces:

```
              ┌──────────────── Game server ────────────────┐
 Player ──▶   │  Lobby manager                              │
              │   ├─ Public casino #1  (18/24 players)      │
              │   ├─ Public casino #2  (24/24, full)        │
              │   └─ Private lobby "maria's place" (4/24)   │
              │        └─ Poker table, Blackjack, ...       │
              └─────────────────────────────────────────────┘
```

A **lobby** is one shared 3D casino: everyone in it sees each other walk around. Each **table** in
a lobby runs one game using the rules engine. Public and private lobbies differ only in who can
join.

## Why a `shared` package?

Game rules are written once as **pure functions**: `(state, action) => newState`.

- **Testable:** no network, database or timers, so every rule can be unit tested in milliseconds.
- **Deterministic:** randomness comes from a seeded RNG passed in, so any hand can be replayed exactly.
- **Reused:** the client imports the same code to validate input and preview results before the
  server confirms them.

## Provably fair shuffling (planned, Phase 1)

Before a hand, the server commits to a random seed by publishing `SHA-256(seed)`. The deck is
shuffled with a seeded Fisher–Yates shuffle. After the hand the seed is revealed, so anyone
can re-hash it to confirm it matches the commitment, then re-run the shuffle and check the deal.

## Technology choices

| Concern      | Choice                  | Reason                                                             |
| ------------ | ----------------------- | ------------------------------------------------------------------ |
| Language     | TypeScript (strict)     | One language end-to-end, types shared across the wire              |
| Rendering    | Three.js (WebGL)        | 3D lobby with toon shading; characters built from code-made shapes |
| Transport    | WebSockets (`ws`)       | Low-latency, bidirectional, simple to host                         |
| Validation   | Zod                     | Untrusted client messages are parsed, never trusted                |
| Storage      | SQLite                  | Zero-config, file-based, plenty for this scale                     |
| Desktop      | Electron                | Ships the same web client as a Windows app; Steam-compatible       |
| Tests and CI | Vitest + GitHub Actions | Fast tests on every push and pull request                          |

## Designed for extension

The core game is built so future features (see [FUTURE.md](FUTURE.md)) slot in without rewrites:

- **Data-driven layouts.** Areas such as the casino floor are described as data (positions of tables,
  machines, decorations and doors), not hard-coded scenes.
- **Areas connected by doors.** The casino is the first area; a town, a store or a house is just another one.
- **Generic interaction points.** "Press E" can open a poker table, a job minigame or a store.
- **Modular characters.** Avatars are assembled from parts (body, hair, eyes, outfit, hat,
  accessories, face decals), so a new item is a new part definition.
- **One server-owned economy.** Every chip change, from a bet to a job payout, goes through the
  server, so new ways to earn or spend are automatically cheat-resistant.
