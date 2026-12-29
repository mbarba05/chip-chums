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
| 7   | Desktop app, offline play and deployment      | ✅ Done (PR #11–13) |
| 8   | A livelier casino: crowds, bar, TVs, upstairs | ✅ Done (PR #16–20) |
| 9   | Games floor: wheel, craps and horse racing    | ✅ Done (PR #22–47) |
| 10  | The town: neighborhood, your house, shops     | 🚧 In progress      |
| 11  | Polish and launch                             | Planned             |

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

### Phase 7: Desktop app, offline play and deployment

- Electron wrapper and a Windows installer (electron-builder), served from a private `app://`
  scheme with a strict security policy
- GitHub Actions release workflow that attaches the installer (and a Linux AppImage) to
  GitHub Releases
- **Offline play:** the real game server runs in a Web Worker, so the website and the app work
  with no server at all
- Server as a one-file Docker image with a health check, a Fly.io config and an auto-deploy
  workflow; the web client on GitHub Pages
- "Play now" link in the README. See [DEPLOYMENT.md](DEPLOYMENT.md).

### Phase 8: A livelier casino: crowds, the bar, TVs and a second floor

The casino should feel busy even when you're the only real player. Shipped in five PRs:
**8a** the bar, drinks, getting drunk and transfer codes (done); **8b** crowds and TVs (done);
**8c** the second floor, stairs and jumping (done); **8d** dealers and more distinct
characters (done); **8e** a front door and the outside (done).

- **Crowds of NPCs who aren't gambling.** Patrons watch the TVs, sit at the bar, chat in
  groups and wander, while others still play at the tables as they do today. Each NPC picks an
  activity, does it for a while, then moves on. They keep yielding seats to real players.
- **TVs** around the casino play something: a cartoon "channel" of looping animated shows,
  drawn in code like the rest of the art. Later they show the horse races live (Phase 9).
- **Done in 8b:** a crowd of up to 12 patrons (fewer as real players arrive, never below 3). They
  sit on bar stools and order drinks with their own pocket money, curl up on the lounge couches,
  stand and watch TV, and walk over to chat with each other. Three wall TVs show "CC TV", an
  original cartoon channel drawn on a canvas (Critter Chef, Space Bunnies, Chip News). You can
  sit on the stools and couches too (E to sit, Esc or WASD to stand), and order from a stool.
- **The bar.** A bartender sells alcoholic drinks (beer, cocktails, shots) for **cash** (not chips). The server checks you're at
  the counter and charges your wallet, like the cashier.
- **Hold and sip.** A bought drink sits in your character's hand. Press a button to take a sip,
  and the liquid visibly drops (in the 3D glass and on a small HUD gauge) until it's empty. A
  new "held item" system, so food or other items can use it later.
- **Getting drunk.** Each finished drink raises an intoxication level that wears off over time.
  The server tracks it, because it changes the legal walking speed. As it rises:
  - **Visuals go wonky:** a full-screen effect with drifting, oversaturated colors, a wavy
    warp, double vision and a gentle sway, getting stronger with each drink.
  - **Your critter shows it:** yawns, a sleepy face, a wobbly walk, slower and drifting off
    course. Other players see the walk and the face.
  - **Too many in a row** and your critter nods off for a moment.
  - A setting tones the screen effects down or off for anyone who gets motion sick.
- **Transfer codes: take your account to another device.** Accounts have no password: they're
  tied to a token saved in the browser or app, so clearing browser data or switching computers
  starts a new account. In the 🏆 profile panel, "Get transfer code" shows a short code (like
  `CHIP-7KQ2XM`) that works once and expires after 10 minutes. On the other device, enter it in
  the menu ("Have a transfer code?") to sign in to the same account. The server stores codes
  hashed and limits wrong guesses, like it does with tokens.
- **A second floor** joined by a staircase. Movement, collision, the camera, NPCs and the
  server's checks all learn about height and floors. NPCs use the stairs.
- **Done in 8c:** the High Roller Lounge upstairs, with VIP Hold'em, VIP Blackjack, VIP
  Roulette, jackpot slots and a TV lounge, reached by a staircase along the back wall. Floors
  above you are cut away so you can always see in. NPCs take the stairs. Space to jump.
- **8d: dealers and distinct characters (done).** A dealer NPC behind every table who deals, spins
  and collects (visual only; the server still runs the game). Each species gets its own shape,
  not just ears: a big round bear, a long-snouted fox, a small bunny with buck teeth and big
  feet, a raccoon with a ringed tail, a cat with whiskers.
- **8e: a front door and the outside (done).** A real front wall with sliding glass doors that
  open as you walk up, a red canopy and carpet, and a "CHIP CHUMS CASINO" marquee in chasing
  bulbs with a giant chip on the roof. Outside: a sidewalk, a road with parked cars and lamp
  posts, a row of shops across the street ("coming soon": the town comes later), roadblocks at
  both ends where the town will join, and a night sky. The front wall (and anything right in
  front of the camera) fades out while it's between the camera and you. Walkable ground is now
  the building plus "regions" per floor (the doorway and the street), so new areas join by
  adding a region.

Decided by the user: the drinks are alcoholic, and being drunk shows on screen. Simulated
gambling already sets the game's age rating, so this doesn't change it much.

### Phase 9: A games floor upstairs: the prize wheel, craps and horse racing

Decided by the user: upstairs stops being the High Roller Lounge and becomes the **Games
Floor**, home to the new games. The high-stakes tables get a room of their own downstairs.
Shipped in five PRs:

- **9a: the High Roller Room (done).** A new wing off the right-hand wall of the main floor,
  through a doorway with brass posts, velvet ropes and a sign, with burgundy-and-gold walls and
  a black-and-gold carpet. VIP Hold'em, VIP Blackjack, VIP Roulette and the jackpot slots
  move in (same table ids, so stats carry over). Upstairs is renamed the Games Floor and keeps
  its TV lounge. Wings are data (`AreaLayout.wings`). NPCs now plan their walks with A*
  pathfinding on a grid, so they find their way through doorways and around tables instead of
  getting stuck in the pockets between them.
- **9b: ceilings and TV channels (done).** Every floor is always there: the main floor has a
  ceiling (the Games Floor's slab), so walking up the stairs you see the Games Floor come into
  view instead of it appearing. The camera slides along ceilings instead of zooming in. Six
  TV channels (CC Toons, Chip News 24, Chip Sports, Nature Nook, CC Tunes, Fun Zone) on six
  TVs, each on its own; walk up to one and press **E** to change it (on your screen only).
  Also: you sit in the free chair nearest you; blackjack and roulette tables have 4 chairs,
  spread out so nobody overlaps; you start out on the street and walk in; and NPCs are already
  busy (at tables, on couches, watching TV) when you arrive instead of piling in on top of you.
- **9c: craps (done).** A 6-seat table on the Games Floor (5–500) with the full layout of a
  real table: pass line, don't pass, come, don't come, field, odds behind line and come bets
  (3-4-5×, true odds), place, buy and lay bets on 4–10 (5% commission on buys and lays, taken on
  wins), Big 6 and Big 8, hardways, one-roll bets (any 7, any craps, 2, 3, 11, 12, horn, C&E)
  and hop bets. Place, buy and hardway bets (and come odds) are off on the come-out unless you
  tick "working"; any bet can come down except a pass or come bet with a point. Bets ride from
  roll to roll, even if you walk away. 20 seconds to bet; the seated shooter can throw after 5
  (NPC shooters wait 14), and the dice pass along on a seven-out. Every roll has its own
  committed seed. In 3D: the printed felt, an ON/OFF puck, and dice that land on the server's
  roll. NPCs play the line with odds, come bets with odds, and sometimes a place bet, hardway or
  long shot.
- **9d: horse racing.** A betting counter with win, place and show bets on cartoon horses.
  Each race is decided by a committed seed like every other game, then shown as an animated
  race on the big screen and on its own TV channel.
- **9e: the prize wheel.** Pay to spin a big wheel; it lands on a payout multiplier. 24 slices:
  6 × 0.1x, 5 × 0.2x, 5 × 0.5x, 3 × 1x, 2 × 2x, 1 × 3x, 1 × 4x, 1 × 5x, for about 96% payback
  over time. Verifiable like every other game.

### Phase 10: The town: a neighborhood, your house and the shops

The street outside the casino opens onto a small town. Requested by the user on 2026-12-13.

- **10a: an intro and a character you make once.** "MB Studios" plays when the game opens,
  then a new device makes its character (name, critter, fur, outfit). The account keeps it:
  the main menu only shows it, and signing in elsewhere brings it along. Shift to sprint
  shipped just before (PR #29).
- **10b: a balcony (done).** The Games Floor has a balcony over the street, through two
  doorways either side of the big sign, with couches looking out.
- **10c: the neighborhood (done).** Main Street runs on past the casino to road closures
  at x ±100. Maple Lane (seven houses) turns off the west end, Chip Park (fountain, pond,
  benches) is off the east end. Across from the casino, Critter Cuts dyes your fur and Threads
  sells outfits, for cash; you try a color on before you buy. NPC patrons stay round the
  casino for now (their path grid would get big); people out walking come with the cars.
- **10d: your house (done).** Buy any house in town at its front door (2,500 to 5,000 cash;
  moving trades the old one in at half price). Inside is a home of your own, far off the map
  (`shared/src/world/homes.ts`): a bed to sleep in (clears drinks and heals), a wardrobe that
  keeps outfits, 19 kinds of furniture placed on a grid (B to decorate), wallpaper and floors,
  and a garage your cars stand in, to drive out and put away. Friends can visit unless it's
  locked. The server checks every purchase and layout; it's all saved to the account.
- **10e: cars (done).** Six cars park along the streets. Steal one with two mini-games
  (pick the lock, then hot-wire it); fail, or "win" faster than a person could, and the
  alarm goes off. Chip Motors, a showroom east along Main Street, sells four models for
  cash; your cars are saved to your account and one waits outside when you arrive. Drive
  with WASD, Shift to boost, H to honk, E to get out; the server checks driving like
  walking. Still to come: traffic and people walking around town.
- **10f: jobs.** Pick a job and switch any time, paid in cash, at the job board beside the
  casino's doors. **Valet (done):** every so often a guest drives in off Main Street (at the wheel, heading west in the casino-side lane toward the lot), round
  the half-circle valet drive to the front doors, and waits with their keys; take them and
  park the car in a bay in the valet lot (west of the food court). Every so often a guest
  comes out to the valet stand: fetch their car round to the doors and they drive away. One
  shared desk for every valet on shift, first to take the keys does the car. 12 to 15 cash a car, plus a tip of up to 25 that drops a coin a
  second past par and 8 for every dent. **Uniforms (done):** clocking on puts you in the job's uniform (valet: red vest and black cap) for everyone to see; clocking off, or leaving, puts your own clothes back. Your saved look never changes. Still to come: others to choose from (bartender,
  dealer's runner, delivery driver, park keeper).

### Phase 11: Polish and launch

- Music, graphics and controls settings (sound effects and volumes shipped in PR #28)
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

| Date       | Decision                                                                                             | Why                                                                                                                                                                                        |
| ---------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 2026-12-11 | TypeScript web stack                                                                                 | Recruiters can play it from a link; one language end to end; easy to wrap as a desktop app                                                                                                 |
| 2026-12-11 | Cartoon casino party game                                                                            | Plays to code-drawn art; multiplayer networking is strong resume material                                                                                                                  |
| 2026-12-11 | Art drawn in code, not AI image generators                                                           | Consistent, crisp at any size, easy to animate and recolor                                                                                                                                 |
| 2026-12-11 | **3D walkable casino** (Three.js) instead of 2D (PixiJS)                                             | Walking up to tables with friends is the core fantasy; real-time movement sync is a great engineering topic                                                                                |
| 2026-12-11 | Electron for desktop, Steam later                                                                    | Friends can download it; the same code runs in the browser                                                                                                                                 |
| 2026-12-11 | Server-authoritative design                                                                          | Prevents cheating; one source of truth for chips and cards                                                                                                                                 |
| 2026-12-11 | Public matchmaking plus private invite lobbies                                                       | Players should never need to type server addresses                                                                                                                                         |
| 2026-12-11 | Provably fair commit–reveal shuffling                                                                | Players can verify the server never rigged a deal                                                                                                                                          |
| 2026-12-11 | TypeScript pinned to ~6.0                                                                            | typescript-eslint doesn't support TypeScript 7 yet; upgrade when it does                                                                                                                   |
| 2026-12-11 | One branch and pull request per phase, Conventional Commits                                          | Clean, reviewable history for the portfolio                                                                                                                                                |
| 2026-12-11 | Per-table stakes and NPC patrons                                                                     | Variety for different bankrolls; keep the casino lively without blocking players                                                                                                           |
| 2026-12-11 | Vite for the client; tsc only type-checks                                                            | Fast dev server and production bundles; one source of truth for types                                                                                                                      |
| 2026-12-11 | Movement rules shared by client and server                                                           | Client prediction and server validation can never disagree                                                                                                                                 |
| 2026-12-11 | Snapshot interpolation (120 ms) for other players                                                    | Smooth motion from 15 Hz updates, the standard approach in online games                                                                                                                    |
| 2026-12-11 | Invite links use `?join=CODE`                                                                        | Works on static hosting such as GitHub Pages with no server-side routing                                                                                                                   |
| 2026-12-11 | Plain DOM for menus (no UI framework)                                                                | A few screens don't justify React; a tiny h() helper keeps it safe and simple                                                                                                              |
| 2026-12-11 | Blackjack deals early once every seated player has bet                                               | A ready table never waits out the 12s timer; the timer still stops one slow player stalling it                                                                                             |
| 2026-12-11 | Typed table views (discriminated union on `game`)                                                    | Client and server can't disagree about a game's state shape                                                                                                                                |
| 2026-12-11 | NPCs are socket-less clients using the normal message path                                           | They obey every rule players do and need no special client code                                                                                                                            |
| 2026-12-11 | NPCs at most half a table, yield seats, think 1–3 s                                                  | Keep the casino lively without ever blocking or stalling real players                                                                                                                      |
| 2026-12-11 | NTP-style clock sync for countdowns                                                                  | Turn timers match the server even when a player's clock is wrong                                                                                                                           |
| 2026-12-11 | "Verify" replays the seed in the browser, not just the hash                                          | A matching hash only proves the seed was fixed; replaying proves it produced those cards                                                                                                   |
| 2026-12-11 | Results wait for the wheel / reels before showing (chips too)                                        | The server knows instantly, but revealing early would spoil the spin                                                                                                                       |
| 2026-12-11 | Roulette chips stay pending until "Place bets"                                                       | A misclick costs nothing, and the server gets one batch per player                                                                                                                         |
| 2026-12-11 | Dev-only `window.chipChums` handle for browser tests                                                 | Lets end-to-end tests walk to a chosen chair through the real movement code                                                                                                                |
| 2026-12-11 | SQLite via Node's built-in `node:sqlite`                                                             | No native add-on to compile (matters for the desktop app); synchronous calls suit the game loop                                                                                            |
| 2026-12-11 | Guest accounts keyed by a random token; only its hash stored                                         | No passwords to manage, and a leaked database file can't be used to sign in                                                                                                                |
| 2026-12-11 | Balances live on the account, not the connection                                                     | A dropped player who reconnects mid-hand still gets their winnings                                                                                                                         |
| 2026-12-11 | Write-behind saves every 2 s, counting chips still on tables                                         | Hundreds of bets don't mean hundreds of disk writes, and a crash never eats a bet                                                                                                          |
| 2026-12-11 | One live connection per account (newest wins)                                                        | Two tabs can't both spend the same chips                                                                                                                                                   |
| 2026-12-11 | Two currencies: cash (earned, later from jobs) and chips (bet)                                       | Jobs and shops can use cash without touching the table economy; the cashier links the two at 1:1                                                                                           |
| 2026-12-11 | The cashier is a world station the server checks distance for                                        | Trades happen at the counter, like the tables, and stations are ready for jobs and shops                                                                                                   |
| 2026-12-11 | Friends leaderboard and cosmetics moved to FUTURE.md                                                 | Both depend on systems (friends list, stores) that don't exist yet                                                                                                                         |
| 2026-12-11 | Offline play runs the real GameServer in a Web Worker                                                | One server codebase; a "Play now" link always works, even before (or without) a hosted server                                                                                              |
| 2026-12-11 | Pure synchronous SHA-256 in shared                                                                   | Web Crypto's digest is async, and the server hashes seeds inside the game loop                                                                                                             |
| 2026-12-11 | Desktop app serves the client from an `app://` scheme                                                | A real origin makes Web Workers and localStorage behave like the web; `file://` breaks both                                                                                                |
| 2026-12-11 | Server shipped as a one-file esbuild bundle in a slim image                                          | No node_modules or build tools in production; CI builds the image and checks `/health` on every PR                                                                                         |
| 2026-12-11 | Fly.io recommended, but any Docker host works                                                        | WebSockets + a volume for SQLite + stop-when-idle keeps a hobby server nearly free                                                                                                         |
| 2026-12-11 | Second floor, craps and horse racing become Phase 8                                                  | Requested with Phase 7 but too large to share its PR; polish moves to Phase 9                                                                                                              |
| 2026-12-12 | Free online server on Cloudflare Durable Objects                                                     | $0 with no card, no cold starts, built-in SQLite; the portable GameServer runs there unchanged                                                                                             |
| 2026-12-12 | One SQL account store, a small driver per SQLite engine                                              | node:sqlite and Durable Object SQLite share every query and migration                                                                                                                      |
| 2026-12-12 | The casino Durable Object ticks only while players are online                                        | Idle days cost nothing against the free plan's daily limits                                                                                                                                |
| 2026-12-12 | Phase 8 is "a livelier casino": crowds, bar, TVs, upstairs                                           | The user wants a busy social space, not only tables; new games move to Phase 9, polish to 10                                                                                               |
| 2026-12-12 | Drinks cost cash and are sipped from a held item                                                     | Gives cash a second use, and sipping is more fun than an instant buy; held items are reusable later                                                                                        |
| 2026-12-12 | Drowsiness is tracked by the server                                                                  | It changes walking speed, which the server enforces                                                                                                                                        |
| 2026-12-12 | Drinks are alcoholic, with a "drunk" screen effect                                                   | The user's call; intensity scales with drinks, and a setting can tone it down for motion sickness                                                                                          |
| 2026-12-12 | Stay on Cloudflare, not Supabase                                                                     | Supabase's free 2M Realtime messages/month would last hours at 15 position updates/s, with no game loop                                                                                    |
| 2026-12-12 | Transfer codes to move an account between devices                                                    | Keeps sign-up-free guest accounts but nobody loses their chips to cleared storage or a new PC                                                                                              |
| 2026-12-12 | Phase 8 ships as three PRs (8a bar, 8b crowds and TVs, 8c upstairs)                                  | Each part is big enough to review on its own, and the bar doesn't wait for the second floor                                                                                                |
| 2026-12-12 | Transfer codes are 6 characters, not 4                                                               | 4 characters is only ~1M codes; 6 plus a server-wide cap of 20 wrong guesses a minute can't be brute-forced                                                                                |
| 2026-12-12 | A transferred device gets its own token                                                              | Moving to a phone shouldn't sign the laptop out; a `device_tokens` table (schema v2) holds the extra tokens                                                                                |
| 2026-12-12 | Fixed a flaky NPC test: it trimmed the newest messages                                               | It kept the first 5,000 messages, so late table states were lost and an NPC turn looked endless                                                                                            |
| 2026-12-12 | The bar keeps protocol v2                                                                            | Every change only adds fields and messages old clients ignore, so v0.7.1 and the live site keep working online                                                                             |
| 2026-12-12 | Seats beyond tables use one generic "perch" message                                                  | Stools and couches work the same way: the server keeps your standing spot and clients draw you on the seat                                                                                 |
| 2026-12-12 | NPCs always leave one stool and one couch seat free                                                  | The crowd should never stop a real player from sitting down, the same idea as "half a table at most"                                                                                       |
| 2026-12-12 | NPCs claim seats and TV spots before walking there                                                   | The long simulation caught two patrons heading for the last two stools, which filled the bar                                                                                               |
| 2026-12-12 | Upstairs, jumping, dealers, better characters and an outside join Phase 8                            | Requested by the user; 8c floors and jumping, 8d dealers and species shapes, 8e front door and outside                                                                                     |
| 2026-12-12 | Floors are a `level` on things in one layout, not separate layouts                                   | Tables, seats and obstacles just say which floor they're on (ground floor by default), so nothing else had to change shape                                                                 |
| 2026-12-12 | Height is never sent, only `level`                                                                   | Height follows from where you stand (a floor, or partway up the stairs), so both sides compute it the same way                                                                             |
| 2026-12-12 | Floors above you are cut away                                                                        | The camera looks down from above; showing the upper floor from below would hide the room you're standing in                                                                                |
| 2026-12-12 | Stairs are entered by where a step crosses their end                                                 | The server sees ~15 positions a second; judging by the start point rejected slightly diagonal steps onto them                                                                              |
| 2026-12-12 | Jumping is only for show                                                                             | No position change, so it can't get anyone past walls or limits; a 600 ms server cooldown stops spam                                                                                       |
| 2026-12-12 | Dealers react to the table state everyone already receives                                           | No new messages: each dealer compares the last two views of its table (`dealerCue`) to deal, spin or collect                                                                               |
| 2026-12-12 | Dealers are obstacles in the shared layout                                                           | Two dealer spots fell outside their table's collision circles; now nobody walks through a dealer, on either side                                                                           |
| 2026-12-12 | Species differ by silhouette: build, head, snout, tail and extras                                    | Ears alone made every critter read as the same animal; the parts catalog gained shape data, not new code paths                                                                             |
| 2026-12-12 | Walkable ground is the bounds plus per-floor regions                                                 | The outside joins the building through a doorway region; a town can join the street the same way, with no new shapes                                                                       |
| 2026-12-12 | Long steps are checked along their length                                                            | The server sees a player every few frames; checking only where a step lands would let a long step hop through a wall                                                                       |
| 2026-12-12 | The front wall fades instead of pushing the camera in                                                | The camera usually sits on the street side of it; pulling in would glue the camera to your back whenever you're inside                                                                     |
| 2026-12-12 | NPC patrons stay indoors for now                                                                     | Their walking is straight lines plus stairs; going out needs a route through the doors, which can come with the town                                                                       |
| 2026-12-12 | Upstairs becomes the Games Floor; high stakes get a downstairs wing                                  | Requested by the user: the new games go upstairs, and the VIP tables keep a room of their own                                                                                              |
| 2026-12-12 | Rooms off the main room are `wings` with a doorway, not new areas                                    | Same lobby, same layout: walking between rooms needs no loading or new messages, and the server checks it like any wall                                                                    |
| 2026-12-12 | The prize wheel pays about 96% over time                                                             | The user's slices (0.1x to 5x); close to the other games' house edge, with a real chance at 2x to 5x                                                                                       |
| 2026-12-12 | NPCs plan walks with A* on a 0.5-unit grid, per floor                                                | Straight lines with sliding got stuck ~100 times per simulated 20 minutes (mostly by roulette tables); now about once                                                                      |
| 2026-12-12 | Every floor always shows; ceilings stop the camera                                                   | Requested by the user: cutting away the floor above looked like magic when walking upstairs                                                                                                |
| 2026-12-12 | TV channels are flipped locally, not synced                                                          | A remote fight between players isn't fun, and it needs no server messages; each TV starts on a different channel                                                                           |
| 2026-12-12 | Craps and horse racing come before the prize wheel                                                   | The user asked for them first                                                                                                                                                              |
| 2026-12-12 | Chair positions live in shared code; the server seats you nearest                                    | Requested by the user: you sat in the first free chair even when standing at the other end of the table                                                                                    |
| 2026-12-12 | 4 chairs at blackjack and roulette (was 5 and 6)                                                     | Requested by the user: chairs under 1 unit apart made people overlap; every table's chairs are now 1.5+ apart                                                                              |
| 2026-12-12 | Players start on the street                                                                          | Requested by the user: you walk in through the front doors                                                                                                                                 |
| 2026-12-12 | A lobby's first NPCs start out already busy, later ones walk in                                      | Requested by the user: a dozen NPCs appearing on top of you looked like players joining; placed, then announced                                                                            |
| 2026-12-12 | TV channels change with E at the TV, not C from anywhere                                             | Requested by the user: more TVs with their own channels, changed by walking up to one                                                                                                      |
| 2026-12-12 | Craps has place, hardway and one-roll bets; odds capped at 3×                                        | Requested by the user (horn and long-shot bets like a real casino); odds have no house edge, so the cap keeps the edge real                                                                |
| 2026-12-12 | Craps betting time is 20s, and the shooter must wait 5s                                              | Requested by the user: with 24 bet spots people need longer to choose                                                                                                                      |
| 2026-12-12 | Craps bets keep riding after you stand up                                                            | A pass line bet can take many rolls; refunding it on walking away would let players dodge a losing point                                                                                   |
| 2026-12-12 | Sounds are synthesized in the browser; a ⚙️ panel sets the volumes                                   | Requested by the user; no audio files to license or download, and table sounds fade with distance so the room is not noisy                                                                 |
| 2026-12-12 | TV shows run 2–8 minutes on the real clock, with ad breaks                                           | Requested by the user: 24-second loops felt like a clip restarting; now a newscast, live games, episodes and playlists                                                                     |
| 2026-12-13 | Shift sprints at 9.5 u/s; the server allows up to 11                                                 | Requested by the user: the casino and street got big enough that walking felt slow                                                                                                         |
| 2026-12-13 | The town is Phase 10; polish and launch moves to Phase 11                                            | The user wants an open-world neighborhood and a house before polishing for launch                                                                                                          |
| 2026-12-13 | A character is made once; the account keeps its name and look                                        | Requested by the user: new looks come from the salon and clothing store in town, which gives cash a use                                                                                    |
| 2026-12-13 | Background music, crowd voices, street sounds, TV and emote audio, all synthesized                   | Requested by the user: the old noise murmur sounded like wind. Wordless "formant" speech makes the crowd and TVs without any recordings                                                    |
| 2026-12-13 | The town is one big walkable area joined to the street, not separate scenes                          | One shared space keeps everyone together and needs no loading; the NPC path grid and shadows only cover the casino and its street, so the town costs little on the server                  |
| 2026-12-13 | Car theft mini-games run on the client; the server times each stage                                  | Play money only, so trusting the client's result is fine; refusing "wins" quicker than a person could manage (or after the time limit) stops a script from stealing cars instantly         |
| 2026-12-16 | Jobs live with the car lot, and the server checks only where the car ends up                         | Driving is already checked like walking, so a valet job needs only "is it in a bay" or "is it at the curb"; the job center sits beside the raceway in the car lot                          |
| 2026-12-16 | Valet cars belong to the valet with the keys; quitting or leaving hands them back to the shared desk | Nobody else can drive or steal a guest's car, and the lot never fills with cars nobody is looking after                                                                                    |
| 2026-12-26 | The town grows outwards as a ring road, with the beach at one end and the freight yard at the other  | Requested by the user: every street now joins another, so there are ways round a roadblock. New houses go last in the list, because a saved address is a place in it                       |
| 2026-12-26 | Police mostly turn up ahead of a fast driver, and people ring in with which way they went            | On the longer streets about half of simulated getaways worked; before the town grew it was about one in five, and now it is about one in four                                              |
| 2026-12-26 | Smuggling cheese ends at the boat with the police still after you                                    | The other jobs for Slick are about hiding until they give up; this one is a dash across town, so roadblocks matter, and bumps cost money instead of failing it                             |
| 2026-12-26 | Big wheel seats are ordinary perches whose place comes from the shared clock                         | Nothing new to send: everyone works out where a cabin is, and getting off puts you back at the gate. Anyone wanted can't board, so it's no hiding place.                                   |
| 2026-12-26 | At the ring toss the client sends aim and power, and the server says what's ringed                   | It pays cash, so scoring can't be the client's. The gold bottle moves each round, and wins a plush for your home the way the Chip Cup does.                                                |
| 2026-12-26 | Police are easier to lose, and the cheese job brings two stars and ends with the police giving up    | From play-testing: at three stars only 1 in 24 simulated drivers got away. Now it is 7 to 18 in 24, and 18 in 24 at two stars. Officers hit a running target more often to make up for it. |
| 2026-12-26 | Everyone starts with 130 health, and each level of endurance or strength adds 6                      | Requested by the user: working out should pay off in health as well as stamina.                                                                                                            |
| 2026-12-26 | The tree with the heart in it is a one-off, twice the size of the others                             | Requested by the user. It has its own shape in grandTree.ts, shared by both looks.                                                                                                         |
| 2026-12-26 | Cars are 85% of the size they're drawn up at, instead of wider roads                                 | Requested by the user: streets felt cramped. Wider roads would have moved every house, and a saved address is a house's place.                                                             |
| 2026-12-26 | Grass beside the streets is open to cars and people, worked out from what's built there              | Requested by the user. See shared grass.ts; a test checks nothing drawn stands on it. The picket fences went, and mailboxes moved up to the porches.                                       |
| 2026-12-26 | Police turn up at least 80 m away, out of sight, and one at a time                                   | From play-testing: they seemed to spawn on you. In simulation 15 to 24 of 24 drivers get away at two or three stars, and 7 of 24 at five.                                                  |
| 2026-12-27 | The pier has its own ice cream menu, and its cones are 3D and shrink as you eat them                 | Sold like the food court's (PIER_STALL), so eating, healing and paying are the same code; a cone is a better thing to walk the beach with than an icon.                                    |
| 2026-12-27 | You swim in the sea off Chip Beach, but round the pier rather than under it                          | The deck's less than half a metre over the water. It keeps the sea on the ground floor, like the grass (see shared sea.ts), so nobody's ever above anyone else.                            |
| 2026-12-27 | Swimming uses stamina, but you can't drown; the police wait on the sand                              | Out of breath you only go slower. The sea's a way to get away, paid for in stamina, and officers can still see you and shoot from the shore.                                               |
| 2026-12-28 | Boats at the pier are hired or bought the way aircraft are, and handle by sliding                    | The same rules people know from Chip Field. A boat keeps some of the way it was going as it turns (shared boats.ts), so it does not feel like a car on blue tarmac.                        |
| 2026-12-28 | The police can see you in a boat, but only from the shore                                            | In the air they lose you at once, which would have made a boat a free escape. Now you have to get out of sight, and a bust puts you back on the sand.                                      |
| 2026-12-28 | You can only get out of a boat at the pier or inside the buoys                                       | Past them there is nowhere to swim to. The rope between the buoys went, so boats can cross the line.                                                                                       |
