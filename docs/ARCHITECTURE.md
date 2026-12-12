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
