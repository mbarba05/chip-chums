# Future roadmap

Ideas planned for after the core game (Phases 0–8) ships. The architecture is set up so each one
can be added without rewriting what exists. See the "Designed for extension" section of
[ARCHITECTURE.md](ARCHITECTURE.md).

## World

- **Expanded casino:** more rooms, a VIP lounge, a bar and a stage. Layouts are data files, so
  rearranging or growing the casino means editing data, not code.
- **Outdoor area:** step outside the casino into a small town. The street outside is in (Phase
  8e); the town joins it where the roadblocks stand, and the shops across the street open.
- **Small open world:** a few streets with houses and stores you can walk into. Each building
  interior is its own area, connected by doors. If the world grows, nearby areas load on demand
  so it stays fast.

## Economy and jobs

- **Jobs:** work a shift (burger counter, valet, store clerk) as a quick minigame to earn
  **cash**, which the cashier trades for chips. Earnings are decided by the server, like every other chip change, so they
  can't be cheated.
- **Stores:** spend cash on outfits, furniture and unlockable cosmetics.
- **Daily streaks** on top of today's daily bonus.
- **Friends leaderboard** once there's a friends list.

## Characters and customization

- **More species and body styles**
- **Hair:** styles and colors
- **Outfits:** tops, bottoms, shoes, hats and accessories
- **Face details:** eyes, brows, mouths, freckles, scars, face paint and tattoos (applied as
  decals)
- **Emotes and animations:** dance, cheer, facepalm, and table-specific reactions
- Characters are built from swappable parts, so each new item is one new part definition. Your
  look is saved to your account and everyone sees it in real time.

## Social

- **Friends list:** see when friends are online and join their lobby
- **Steam integration:** Steam friend invites, achievements, and the overlay
- **Voice or quick chat**
- **Spectating** a friend's table

## Polish and tech

- **Camera:** full mouse orbit (look up and down), zoom, and collision so it never clips
  through walls _(planned for Phase 3)_
- **Graphics settings:** quality presets for low-end PCs
- **Controller support**
- **Hand history:** replay any hand and verify its fairness proof from the UI

## Asked for in play-testing (next up)

- **A third floor:** room for more games once the ground floor fills up (there's still space
  there for now). More floors means more guests, so with it comes more parking: a parking
  garage with its own floors and ramps beside the casino.
- **Cars with their own stats:** each model with its own top speed, acceleration and handling,
  so which car you drive matters in races.
- **Houses with garages:** buy a house in town and keep the cars you own in its garage; take
  out whichever one you want to drive.
- **Mod shop:** tune a car you own, like in racing games: racing tires, a bigger engine, a
  better transmission, each raising its stats. And change its look: paint, a different hood
  color, and more. Tuning is saved to your account and checked by the server, like every
  other purchase.
- **Moving job:** help NPCs carry boxes into a house, once there are more houses in town.
- **Sports betting:** a sportsbook in the casino, with odds to bet chips on, settled by the
  server like every other game. Either simulated games on its screens, or **real games**
  (the NFL first): real matchups and real odds (a 60% / 40% favorite and underdog shown as
  their moneyline prices), straight bets and parlays. That needs a sports odds and scores
  feed (an API with a key; free tiers are small, so the server would fetch on a schedule
  and cache). When a game ends the server settles every bet on it, and the next time you
  log in you get a "you won" or "better luck next time" message, with the chips already
  added or gone. Play money only, like everything else.
- **A real horse track:** Chip Downs outside, with a dirt oval and stands to watch from. It
  runs the very same races as the race book inside (each race is drawn from its schedule and
  its revealed seed, so the TVs inside and the horses on the track always match): bet at the
  window, then go out and watch your horse run.
- **Plinko:** drop a chip down the pegs, a provably fair bounce, paid by the slot it lands in.
- **A gun range** at the casino (target practice for chips, before weapons come to the town).
- **Planes and helicopters** crossing the sky over town, if they look good enough (a news or
  tour helicopter circling the strip, a plane trailing a banner).

## Health, food and the gym (later)

- **Health bar:** lose it in fights and falls; food from the food court and the mart refills
  it (drinks of water already sober you up; food does nothing yet).
- **Stamina bar:** sprinting uses it up and it refills as you rest.
- **Gym:** cardio (treadmills, a running track) grows your stamina, so you can sprint for
  longer; lifting grows your strength (hit harder, carry more on the moving job). Both are
  saved to your account and fade slowly if you stop training.

## Crime and the police (later)

A GTA-style layer: crime pays, but it's risky, so players have to think it through and plan.
Play money only, like everything else, and decided by the server so it can't be cheated.

- **Weapons and PvP:** guns, fighting other players, and getting knocked out (back at a safe
  spot, missing some of the cash you were carrying).
- **Robberies:** hold up the corner mart, a store, or the bank, each harder and paying more than
  the last. Big jobs (the bank) take planning: a crew, a getaway car, and the right timing.
- **Masks:** put one on before a job. Masked, the police only know someone did it: take it off
  out of sight, and they lose you. Without one they know what you look like, and keep after you
  even when you change cars.
- **Wanted level, 1 to 5 stars:** a small crime (a mart hold-up) is one star; hurting civilians,
  other players or the police adds more, up to five. Lay low, out of sight, and the stars wear
  off one by one until the police stop looking.
- **Police who come, not teleport:** a few officers on patrol on the roads, security in the
  casino, guards at the bank. When something's reported, the nearest ones drive over. They
  either miss you or catch you at it and chase you (more of them, faster, the more stars you
  have).
- **Witnesses, not mind-reading:** only crimes someone sees or reports bring the police. A car
  alarm going off while you break in calls them over; a quiet, clean job may not. At the bank,
  a teller or a customer you don't keep calm calls it in. The same crime can go unnoticed or
  bring the whole force, depending on how you do it.
- **Getting caught:** arrested, fined, and some time out (no casino) before you're back.

## Maybe someday

- **Player housing:** decorate your own place in town
- **Seasonal events:** holiday decorations and limited cosmetics
- **More games:** baccarat (craps and horse racing are in)
- **Paintball:** a field in town for team matches, with paint-splat hits and a cash prize for the
  winning side; hits are decided by the server, like laps at the speedway
