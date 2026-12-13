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

## Provably fair shuffling

Before a hand, the server commits to a random seed by publishing `SHA-256(seed)`. The deck is
shuffled with a seeded Fisher–Yates shuffle. After the hand the seed is revealed, so anyone
can re-hash it to confirm it matches the commitment, then re-run the shuffle and check the deal.

## Technology choices

| Concern      | Choice                  | Reason                                                             |
| ------------ | ----------------------- | ------------------------------------------------------------------ |
| Language     | TypeScript (strict)     | One language end-to-end, types shared across the wire              |
| Rendering    | Three.js (WebGL)        | 3D lobby with toon shading; characters built from code-made shapes |
| Bundling     | Vite                    | Instant dev server, optimized production builds                    |
| Transport    | WebSockets (`ws`)       | Low-latency, bidirectional, simple to host                         |
| Validation   | Zod                     | Untrusted client messages are parsed, never trusted                |
| Storage      | SQLite                  | Zero-config, file-based, plenty for this scale                     |
| Desktop      | Electron                | Ships the same web client as a Windows app; Steam-compatible       |
| Offline play | Web Worker              | The real game server runs in the page; no second engine            |
| Hosting      | Cloudflare DO, Pages    | Free server with built-in SQLite; Docker image for anywhere else   |
| Tests and CI | Vitest + GitHub Actions | Fast tests on every push and pull request                          |

## Client structure

```
packages/client/src/
├─ main.ts            Entry point
├─ game.ts            Flow: menu → connect → lobby; wires server messages to the scene
├─ engine/            Renderer, input, orbit camera
├─ style/toon.ts      The art style: toon materials, outlines, palette
├─ world/             Casino built from layout data, table models, interaction points
├─ characters/        Modular critter builder and part catalog
├─ player/            Local player movement (shared rules, client prediction)
├─ net/               Typed connection, snapshot interpolation, remote players
└─ ui/                Main menu, HUD, prompts (plain DOM over the canvas)
```

The client never decides outcomes. It predicts your own movement with the same shared rules the
server uses, interpolates everyone else, and shows what the server says. See
[how-it-works/3d-client.md](how-it-works/3d-client.md).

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

## Shared, timed rounds

Everyone in a lobby experiences the same game at the same moment, because the server runs each
table and players only watch and act:

| Game      | When a round starts                                                                                                   |
| --------- | --------------------------------------------------------------------------------------------------------------------- |
| Blackjack | First bet starts a 12s betting timer; everyone who bet plays together (it deals early if every seated player has bet) |
| Roulette  | First bet starts a 15s timer; one spin settles everyone's bets                                                        |
| Hold'em   | Hands deal automatically when 2+ players are seated; a 30s turn timer stops stalls                                    |
| Slots     | Single-seat machines spin on demand                                                                                   |
| Craps     | First bet starts a 20s timer (the shooter can throw after 5s); bets ride from roll to roll until they're decided      |

Each table has its own **stakes** in the layout (friendly vs high-limit), so limits are data,
not code.

## NPC patrons

AI-controlled guests make the casino feel alive, especially when few real players are online.
They run **on the server** as clients without a socket: they receive the same filtered messages
a player would and act by sending ordinary client messages through the same validation path, so
they obey every rule a player does and everyone in a lobby sees the same NPCs. See
[how-it-works/npc-patrons.md](how-it-works/npc-patrons.md).

Rules they follow:

- **They never crowd out real players.** NPCs use at most half the seats at any table and skip
  single-seat slot machines when players are nearby. When a real player walks up to a table with
  no free seat, an NPC stands up to make room.
- **They never stall a game.** NPCs act after a short, natural-looking pause (1–3s) and never use
  the turn timer.
- **They play sensibly, not perfectly.** Blackjack uses basic strategy, poker bets by hand
  strength with a little randomness, and roulette and slots pick bets within the table's stakes.
- **They have their own chip supply.** NPCs top themselves back up when they run low, so they
  never go broke and leave a table empty. Players can win chips from them at poker; with play money
  only, that's simply part of the fun.
- **They never count toward lobby capacity** or matchmaking, and leave when the last real player does.

## Accounts and saving

Players don't sign up. On a first visit the server creates a **guest account** and hands the
browser a long random token, which it keeps in `localStorage` and sends back on the next
visit. Accounts live in **SQLite** (Node's built-in `node:sqlite`, file
`packages/server/data/chip-chums.db`).

- **The account owns the money.** `PlayerAccount` holds chips, cash and stats. A connection's
  `Session` just points at it, so a player who drops and reconnects mid-hand gets the same
  account, winnings included.
- **Write-behind saving.** Changes mark the account dirty; the server writes all dirty accounts
  in one transaction every 2 seconds, before reading the leaderboard, and on shutdown. Chips
  sitting on a table count as yours when saved, so a crash mid-hand can't eat a bet.
- **Only a hash of the token is stored**, so a copy of the database can't be used to sign in.
- **One connection per account.** Signing in elsewhere closes the older connection.
- **A ledger** records every grant (sign-up, daily bonus) and every cashier trade.

**Two currencies.** Chips are for betting. Cash is general in-game money (jobs will pay it,
shops will take it). The **cashier** is a world _station_: like a table, the server only
accepts a trade from a player standing at it. See
[how-it-works/saving-progress.md](how-it-works/saving-progress.md).

**The bar** is a second station, and the first thing cash buys. Drinks are a _held item_: the
server tracks what's in your paw and how full it is, and broadcasts it so everyone sees your
glass empty sip by sip. Intoxication is stored as `{ level, at }` and decayed on read by a
shared function, so the server (which slows drunk players' legal walking speed) and every
client agree without a timer. See [how-it-works/bar-and-drinks.md](how-it-works/bar-and-drinks.md).

## One server, four places to run it

The game server never touches a socket or the file system directly (see "the server is the
authority" above), so the same `GameServer` runs in four places:

| Where                    | Transport           | Storage                             |
| ------------------------ | ------------------- | ----------------------------------- |
| Hosted free (Cloudflare) | Durable Object      | `SqlAccountStore` on its SQLite     |
| Hosted (Docker, Fly.io)  | WebSocket (`ws`)    | `SqliteAccountStore` on a volume    |
| Offline, in the browser  | Web Worker messages | `MemoryAccountStore` → localStorage |
| Tests                    | `FakeClient`        | `MemoryAccountStore`                |

The desktop app is the web client in an Electron window, so it gets offline play for free and
connects online when the build has a server address. See
[how-it-works/offline-and-desktop.md](how-it-works/offline-and-desktop.md) and
[DEPLOYMENT.md](DEPLOYMENT.md).
