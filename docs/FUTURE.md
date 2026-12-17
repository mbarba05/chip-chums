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
- **Sports betting:** a sportsbook in the casino, with simulated games on its screens and
  odds to bet chips on, settled by the server like every other game.

## Maybe someday

- **Player housing:** decorate your own place in town
- **Seasonal events:** holiday decorations and limited cosmetics
- **More games:** baccarat (craps and horse racing are in)
- **Paintball:** a field in town for team matches, with paint-splat hits and a cash prize for the
  winning side; hits are decided by the server, like laps at the speedway
