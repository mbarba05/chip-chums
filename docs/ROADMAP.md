# Roadmap and decision log

The full plan for the core game, plus the reasoning behind the big decisions. Ideas for
after launch live in [FUTURE.md](FUTURE.md).

## Vision

**Chip Chums** is an online cartoon casino party game. You walk your avatar around a 3D
casino, see other players moving in real time, and walk up to any table to play poker,
blackjack, roulette or slots together. Everything uses **play money only**.

How you play:

- **Play Online:** join a public casino with other people (instances open automatically as
  others fill up)
- **Private Lobby:** your own casino, with friends invited by link or code
- **Platforms:** in the browser, and later as a downloadable desktop app, possibly on Steam

## Phases

| #   | Phase                                         | Status              |
| --- | --------------------------------------------- | ------------------- |
| 0   | Foundation: monorepo, tooling, CI             | ✅ Done (PR #1)     |
| 1   | Rules engine: all four games, provably fair   | ✅ Done (PR #2)     |
| 2   | Multiplayer server: lobbies, movement, tables | ✅ Done (PR #4, #5) |
| 3   | 3D client                                     | ✅ Done (PR #7)     |
| 4   | Multiplayer gameplay and NPC patrons          | ✅ Done (PR #8)     |
| 5   | Game polish: all four table UIs               | ✅ Done (PR #9)     |
| 6   | Persistence and progression                   | ✅ Done (PR #10)    |
| 7   | Desktop app and deployment                    | ⏭️ Next             |
| 8   | Polish and launch                             | Planned             |

### Phase 3: 3D client

Turn the prototype (`prototypes/3d-lobby`) into the real client in `packages/client`.

- Vite + TypeScript + Three.js project setup
- Build the casino **from the shared layout data** (`CASINO_FLOOR`), including both high-limit tables
- Toon shading and outline style from the prototype
- **Modular character builder:** body, head, ears, eyes, outfit and accessories as swappable
  parts, ready for future customization
- Third-person controls: WASD, plus a **full mouse-orbit camera that can look up and down**,
  scroll to zoom, and camera collision so it never clips through walls
- **Areas and interaction points:** "Press E" works for any interactable (tables now; jobs and
  doors later)
- Main menu: name and avatar, **Play Online**, **Create Private Lobby**, **Join with code**
- Connect to the server: handshake, join a lobby, send movement, apply corrections

### Phase 4: Multiplayer gameplay and NPC patrons

- Other players' avatars, smoothed with interpolation between server ticks
- Name tags, chat bubbles and emotes
- Sit and stand animations; the camera swoops to the table view
- **Hold'em fully playable** from the table view: cards, chips, bet slider, turn timer
- **NPC patrons** (design in [ARCHITECTURE.md](ARCHITECTURE.md#npc-patrons)):
  server-side AI guests that walk around and play, take at most half a table, give up seats
  to real players, and act within 1–3s so they never stall a round

### Phase 5: Game polish

- Blackjack, roulette (spinning wheel landing on the real pocket order) and slots (reels
  stopping on the real strip positions) table UIs
- Betting timers shown on screen, so everyone sees when the round starts
- Win and lose animations, chip-stack visuals and payout banners
- "Verify this hand" view showing the fairness commitment and revealed seed

### Phase 6: Persistence and progression

- SQLite storage: guest accounts with a saved token, so chip balances survive restarts
- Daily free chips, stats (rounds per game, biggest win, net winnings), a leaderboard
- A second currency, in-game **cash**, and a cashier counter with an attendant that trades cash
  for chips and back
- Moved to [FUTURE.md](FUTURE.md): a friends leaderboard (needs a friends list) and unlockable
  cosmetics (need the stores)

### Phase 7: Desktop app and deployment

- Electron wrapper and a Windows installer (electron-builder)
- GitHub Actions release workflow that attaches the installer to GitHub Releases
- Host the server (e.g. Fly.io or Render) and the web client (GitHub Pages)
- "Play now" link in the README

### Phase 8: Polish and launch

- Sound effects and music, settings menu (volume, graphics quality, controls)
- Accessibility pass (readable fonts, colorblind-safe suits)
- Performance pass, README with GIFs, final architecture docs

### Later: Steam

- `steamworks.js` for friend invites, achievements and the overlay; a store page. Steam
  Direct charges a one-time $100 fee per game. Play money with no purchase or cash-out keeps
  it within Steam's rules.

## Game design rules

Decisions about how the game should feel. Follow these when building features.

- **Shared, timed rounds.** Everyone at a table plays the same round together. Blackjack and
  roulette start a timer at the first bet; Hold'em auto-deals and has a turn timer.
- **Different stakes per table.** Friendly and high-limit tables, configured in layout data.
- **NPCs never block players.** At most half a table, give up seats, act quickly.
- **Play money only.** Chips and cash are in-game currencies. Neither can ever be bought with
  real money or turned into it.
- **Original content.** Our own characters, name and art; no copying existing games.
- **Built to extend.** Layouts, characters, areas and interactions are data-driven, so the
  ideas in [FUTURE.md](FUTURE.md) (jobs, a town, deep customization) slot in later.

## Decision log

| Date       | Decision                                                       | Why                                                                                                         |
| ---------- | -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| 2026-12-11 | TypeScript web stack                                           | Recruiters can play it from a link; one language end to end; easy to wrap as a desktop app                  |
| 2026-12-11 | Cartoon casino party game                                      | Plays to code-drawn art; multiplayer networking is strong resume material                                   |
| 2026-12-11 | Art drawn in code, not AI image generators                     | Consistent, crisp at any size, easy to animate and recolor                                                  |
| 2026-12-11 | **3D walkable casino** (Three.js) instead of 2D (PixiJS)       | Walking up to tables with friends is the core fantasy; real-time movement sync is a great engineering topic |
| 2026-12-11 | Electron for desktop, Steam later                              | Friends can download it; the same code runs in the browser                                                  |
| 2026-12-11 | Server-authoritative design                                    | Prevents cheating; one source of truth for chips and cards                                                  |
| 2026-12-11 | Public matchmaking plus private invite lobbies                 | Players should never need to type server addresses                                                          |
| 2026-12-11 | Provably fair commit–reveal shuffling                          | Players can verify the server never rigged a deal                                                           |
| 2026-12-11 | TypeScript pinned to ~6.0                                      | typescript-eslint doesn't support TypeScript 7 yet; upgrade when it does                                    |
| 2026-12-11 | One branch and pull request per phase, Conventional Commits    | Clean, reviewable history for the portfolio                                                                 |
| 2026-12-11 | Per-table stakes and NPC patrons                               | Variety for different bankrolls; keep the casino lively without blocking players                            |
| 2026-12-11 | Vite for the client; tsc only type-checks                      | Fast dev server and production bundles; one source of truth for types                                       |
| 2026-12-11 | Movement rules shared by client and server                     | Client prediction and server validation can never disagree                                                  |
| 2026-12-11 | Snapshot interpolation (120 ms) for other players              | Smooth motion from 15 Hz updates, the standard approach in online games                                     |
| 2026-12-11 | Invite links use `?join=CODE`                                  | Works on static hosting such as GitHub Pages with no server-side routing                                    |
| 2026-12-11 | Plain DOM for menus (no UI framework)                          | A few screens don't justify React; a tiny h() helper keeps it safe and simple                               |
| 2026-12-11 | Blackjack deals early once every seated player has bet         | A ready table never waits out the 12s timer; the timer still stops one slow player stalling it              |
| 2026-12-11 | Typed table views (discriminated union on `game`)              | Client and server can't disagree about a game's state shape                                                 |
| 2026-12-11 | NPCs are socket-less clients using the normal message path     | They obey every rule players do and need no special client code                                             |
| 2026-12-11 | NPCs at most half a table, yield seats, think 1–3 s            | Keep the casino lively without ever blocking or stalling real players                                       |
| 2026-12-11 | NTP-style clock sync for countdowns                            | Turn timers match the server even when a player's clock is wrong                                            |
| 2026-12-11 | "Verify" replays the seed in the browser, not just the hash    | A matching hash only proves the seed was fixed; replaying proves it produced those cards                    |
| 2026-12-11 | Results wait for the wheel / reels before showing (chips too)  | The server knows instantly, but revealing early would spoil the spin                                        |
| 2026-12-11 | Roulette chips stay pending until "Place bets"                 | A misclick costs nothing, and the server gets one batch per player                                          |
| 2026-12-11 | Dev-only `window.chipChums` handle for browser tests           | Lets end-to-end tests walk to a chosen chair through the real movement code                                 |
| 2026-12-11 | SQLite via Node's built-in `node:sqlite`                       | No native add-on to compile (matters for the desktop app); synchronous calls suit the game loop             |
| 2026-12-11 | Guest accounts keyed by a random token; only its hash stored   | No passwords to manage, and a leaked database file can't be used to sign in                                 |
| 2026-12-11 | Balances live on the account, not the connection               | A dropped player who reconnects mid-hand still gets their winnings                                          |
| 2026-12-11 | Write-behind saves every 2 s, counting chips still on tables   | Hundreds of bets don't mean hundreds of disk writes, and a crash never eats a bet                           |
| 2026-12-11 | One live connection per account (newest wins)                  | Two tabs can't both spend the same chips                                                                    |
| 2026-12-11 | Two currencies: cash (earned, later from jobs) and chips (bet) | Jobs and shops can use cash without touching the table economy; the cashier links the two at 1:1            |
| 2026-12-11 | The cashier is a world station the server checks distance for  | Trades happen at the counter, like the tables, and stations are ready for jobs and shops                    |
| 2026-12-11 | Friends leaderboard and cosmetics moved to FUTURE.md           | Both depend on systems (friends list, stores) that don't exist yet                                          |
