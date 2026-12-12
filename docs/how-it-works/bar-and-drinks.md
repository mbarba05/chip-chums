# How the bar, sipping and getting drunk work

Interview notes on `packages/shared/src/core/bar.ts`, the server's bar handlers in
`gameServer.ts`, and the client's `drinks/` folder and `engine/drunkPass.ts`.

## One set of rules, shared

Prices, sips per drink, strength, how fast it wears off and how much it slows you all live in
`shared/core/bar.ts`. The server uses them to decide. The client uses the same functions to
show the same numbers, and to keep wearing the effect off smoothly between server updates.

## Intoxication is a number that decays on read

Each player has `{ level, at }`: the level (0–100) when it last changed, and when. The level
now is `level - minutes since at × 6`, never below zero. Nothing ticks, nothing is saved every
frame, and both sides compute the same value from the same two numbers. The client converts
`at` with the clock offset it already keeps for turn timers (`net/clock.ts`).

A sip adds `strength / sips` after decaying first, so drinking slowly gets you less drunk than
drinking fast. Water has negative strength.

## Buying and sipping, server side

- `buyDrink`: you must be in a lobby, awake, standing within the bar's radius, empty-handed,
  with enough **cash** (not chips). The price leaves your cash and is written to the ledger as
  a `drink` entry, like a cashier trade.
- `sip`: one sip at most every 600 ms. Faster sips are ignored, not errors, because the
  client sends them while F is held down. The last sip empties the glass.
- `putDown`: drops the drink.
- Every change is broadcast as `drinkStatus { held: { drink, fill }, intoxication,
asleepUntil }` to the lobby, and the same status is in each player's snapshot, so someone
  joining later sees who's holding what.

## Passing out

If a sip takes you to 100, the glass drops and you nap for 8 seconds: moves get corrected,
and buying, sipping and sitting are refused. The status records `asleepUntil`, and the
intoxication is set to 70 _at the wake-up time_. Because the decay only counts time after
`at`, you stay at 70 through the nap and start sobering up when you wake. No timer needed.

## Drunk players really walk slower

The server's movement check allows `maxWalkSpeed × walkSpeedFactor(level)` (down to 55% when
very drunk). The client slows by the same rule, so honest players are never corrected. The
client is never _faster_ than the server: if anything, its copy of the level is older, so it
thinks you're slightly drunker.

The wander (your walk bending off course) is client-only. The server checks distance and
walls, not direction, so there's nothing to enforce.

## What you see

- **Your critter:** the glass hangs from a `hand` group on the right arm, counter-rotated so it
  stays upright, and tips toward the mouth during a sip. The liquid is a cylinder scaled from
  its base. Drunk critters sway, tilt their heads and get heavy eyelids. Napping critters
  slump with their eyes shut and a 💤 bubble. Everyone sees this for everyone.
- **The screen** (`engine/drunkPass.ts`): when you're drunk, the scene renders into an
  offscreen target and one full-screen triangle runs a shader that rotates hues, boosts
  saturation, warps the image in slow waves, adds a drifting second copy (double vision), color
  fringes and a vignette. A nap fades it nearly to black. When sober the pass is skipped, so
  it costs nothing. The camera also rolls gently.
- **Settings:** 🏆 → _Drunk screen effects_: Full, Gentle (35%) or Off, saved in
  `localStorage`. Off also tones down the wander. Being drunk still slows you (that's a server
  rule), but nothing on screen moves.

## Transfer codes

Accounts are guest accounts tied to a token on the device. To move one, 🏆 → _Get a transfer
code_ asks the server for a code like `CHIP-7KQ2XM`. On the other device, the menu's _Have a
transfer code?_ sends it in `hello` instead of a token.

- 6 characters from a 31-letter alphabet with no look-alikes (no 0/O, 1/I/L): about 887 million
  codes. Typing is forgiving: case, spaces and the `CHIP-` prefix are optional.
- Works **once**, for **10 minutes**. Asking again replaces the old code.
- Only the SHA-256 of a code is kept, like tokens.
- Wrong guesses are capped at 20 a minute **server-wide**, so guessing a live code would take
  centuries.
- Redeeming gives the new device **its own token** (a `device_tokens` row, schema v2). The old
  device keeps working, and the one-connection-per-account rule still applies.
- Codes live in memory. If the server restarts in those 10 minutes, ask for a new one.
