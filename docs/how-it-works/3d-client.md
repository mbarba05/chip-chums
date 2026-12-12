# How the 3D client works

Interview notes on the browser client in `packages/client`. Everything you see is drawn from
code: there are no 3D model or texture files.

## The look: toon shading and outlines

Two tricks make plain shapes look like a cartoon:

1. **Toon materials.** `MeshToonMaterial` with a 3-pixel gradient texture. Instead of smooth
   lighting, each surface snaps to one of three brightness bands, like cel animation.
2. **Outlines.** Three's `OutlineEffect` renders every mesh a second time, slightly enlarged, with
   front faces culled and a dark color. Only the edges of that "inverted hull" show around the
   real mesh, giving the ink outline.

Signs, cards and the carpet are drawn on 2D canvases at runtime and used as textures.

## The world is built from data

`buildCasino(CASINO_FLOOR)` reads the same layout object the server uses. The room is sized from
its bounds, and each table is placed, rotated and given the right number of chairs from its
entry. Adding a table to the layout adds it to both the server and the 3D scene. The server is
unaware of chairs; the client derives seat positions from the table model.

## Characters

A critter is ~40 primitives (spheres, capsules, cones, a tube for the tail) assembled by
`buildCharacter(avatar)`. A part catalog decides each species' ears, tail and face markings.
Legs, arms and head hang from pivot groups, so animation is just rotating pivots:

- **Walk:** legs and arms swing opposite each other on a sine wave, scaled by speed
- **Idle:** a gentle bob
- **Sit:** legs rotate forward 90° and the body lifts to chair height

## Moving your own player: client prediction

Waiting for the server before moving would add your ping to every keypress. Instead:

1. The client moves you **immediately** using `stepMovement()` from the shared package.
2. Fifteen times a second, if you moved, it sends `{ x, z, rotY, seq }` to the server.
3. The server checks the move with `isWalkable()` from the same package and a speed limit.
   If it fails, it replies with a `correction` and the client snaps you back.

Because both sides run identical rule code, honest players are never corrected. `stepMovement`
also pushes you out of obstacle circles, so you slide around tables instead of sticking to them.

## Seeing other players: snapshot interpolation

The server broadcasts positions 15 times a second. Drawing each one as it arrives would look
like a slideshow, and network jitter would make it worse. So each remote player keeps a buffer
of timestamped snapshots and is drawn **120 ms in the past**, blending between the two
snapshots that surround that moment:

```
snapshots:   A(t=1000)        B(t=1066)        C(t=1133)
render time:              ▲ now − 120ms → 70% of the way from A to B
```

The delay means there's almost always a "next" snapshot to blend toward, even if one arrives
late. Walk-animation speed comes from the distance between snapshots. This is the same
technique used in Source-engine games and most online shooters.

## The camera

A third-person orbit camera defined by **yaw, pitch and distance** around a point above the
player's head:

- Mouse drag changes yaw and pitch (clamped from slightly below eye level to almost overhead)
- The wheel zooms (2.5–16 units)
- **Wall collision:** each frame a ray is cast from the player toward the desired camera spot.
  If it hits a wall, the camera moves to just in front of the hit. It snaps in instantly but
  eases back out, which avoids the "camera popping" seen in many games.
- Movement is camera-relative: W walks away from the camera

The math is pure functions (`applyLook`, `orbitOffset`), so it's unit tested without a browser.

## Sitting down: the table camera

The camera has "shots": fixed position and look-at pairs. Sitting down blends from the orbit
camera to an over-the-shoulder view of the felt over 0.8 s on a smoothstep curve, blending
position and look-at together so the camera arcs instead of cutting. Standing up blends back.
The avatar glides into the chair over the same moment.

## Playing Hold'em

The table screen is plain DOM over the canvas, drawn only from the server's `HoldemView`. Every
action button comes from the view's `legal` field, so the client never offers an illegal move.
The same view is drawn in 3D, with community cards and pot on the felt and cards in front of each
player, so people walking past can watch.

Turn timers come from the server as timestamps. The client syncs its clock NTP-style: it sends a
ping at local time t0, the server replies with its time S, and the pong arrives at t1. The server
read S at about (t0 + t1) / 2, so offset = S − (t0 + t1) / 2, keeping the sample with the
shortest round trip. Countdowns match the server even if the player's PC clock is minutes off.

## The other table screens

Every game implements one `TableScreen` interface (`render(view, me, wallet)`, `tick()`), and
`game.ts` routes each table's state to its screen and its 3D visual. Adding a game means
adding a screen and a visual, with no special cases in the game loop. The display rules live in
pure modules (`blackjackLogic`, `rouletteLogic`, `slotsLogic`, `tableKit`) with their own
tests.

- **Roulette:** the 3D wheel is drawn in real European pocket order. To land the ball in the
  server's number, the client has to know where pocket n sits on the wheel mesh. three.js puts
  cylinder-cap vertex θ at (r·sinθ, r·cosθ) with uv (½ + ½cosθ, ½ + ½sinθ), and a canvas
  texture maps canvas angle a to uv (½ + ½cos a, ½ − ½sin a), so θ = −a. A unit test checks
  this against three.js's real geometry. The spin is fixed-length: the wheel turns three
  times while the ball circles the other way. The ball's final angle is worked out first, so
  it lands in the right pocket at the moment the wheel stops.
- **Slots:** each reel is a DOM strip of five copies of the real reel strip, and spinning
  animates `translateY` to the last copy at the server's stop index. A test checks against 50
  seeded spins that the 3×3 window drawn is exactly the window the server computed.
- **No spoilers:** the server settles a spin instantly, but the result banner and the HUD's
  chip count wait until the wheel or reels stop.

## Chat, bubbles and emotes

Chat messages appear in the log and as a comic speech bubble drawn on a canvas above the
speaker, word-wrapped by `wrapText()`. Emotes play an animation on everyone's screen. Every
part of the character hangs from a `pose` group, so an emote can lift the whole body while the
movement code owns the root position.

## Interactions

Anything can register an `InteractionPoint`: position, radius, label. Each frame the client
finds the nearest point in range and shows "[E] sit at High Limit Blackjack · 100–5,000".
The client's radius is slightly smaller than the server's, so a prompt you see is always
accepted. Future job stations, shops and doors use the same system.

## Testing it for real

Besides unit tests, the client was tested end to end by driving headless Edge browsers via the
Chrome DevTools Protocol: joining lobbies by invite link, chatting, and playing every game. In
dev builds, `window.chipChums` exposes the game, so a test can read the player's position and
aim the camera to walk to a chosen chair through the real movement code. In one run a test
player bet 50 at blackjack and won when the dealer busted, placed four roulette bets and watched
the wheel land, spun the slots four times, and played a Hold'em hand against a second browser.
Each time, **🔍 Verify** confirmed the round in the browser.

## Distinct species and dealers (Phase 8d)

Every species used to be the same body with different ears. The parts catalog
(`characters/parts.ts`) now also holds shape data, and `buildCharacter` reads it:

| Species | Build            | Face                                  | Tail and extras                       |
| ------- | ---------------- | ------------------------------------- | ------------------------------------- |
| Cat     | slim             | small muzzle, triangle nose, whiskers | thin S-curl                           |
| Fox     | slimmest, tall   | long pointed snout, dark-tipped ears  | big brush with a pale tip, pale chest |
| Bunny   | small and short  | long ears, buck teeth                 | puff, big feet                        |
| Raccoon | medium           | mask, short pointed nose              | ringed brush                          |
| Bear    | widest, big head | big round muzzle, big dark nose       | stub, thick legs                      |

Because these are data, a new species is one catalog entry; a test checks that no two species
share a silhouette.

**Dealers** stand behind every table except the slot machines (`world/dealers.ts`). They're only
for show: the server runs the games. Each dealer keeps the last view of its table and
`dealerCue(previous, next)` decides what to do: deal a new hand or street, deal each blackjack
card, rake in chips at the result, spin the roulette wheel for a new result, and call "Place your
bets!" when betting opens. Every lobby member already receives every table's (filtered) state, so
this needed no new messages. Their spots come from `dealerSpot()` in the shared layout, which
also adds a small obstacle there, so nobody walks through a dealer.
