# How the NPC patrons work

Interview notes on the AI guests in `packages/server/src/npc`.

## The key idea: an NPC is just a client without a socket

The easy way to add bots is to give them special server code that moves them and changes table
state directly. That creates a second, privileged path through the game, where bugs and cheats
can hide.

Instead, each NPC is a normal `Session` whose transport has no socket:

```
real player:  WebSocket ──JSON──▶ GameServer.receive() ──▶ validation ──▶ tables
NPC patron:   Patron    ──JSON──▶ GameServer.receive() ──▶ validation ──▶ tables
                 ▲                                                         │
                 └──────── Transport.deliver(message) ◀── filtered views ◀─┘
```

Consequences:

- **They can't cheat.** Moves go through the speed check and walkable-ground check, sitting
  requires being next to the table, and bets go through the table rules and even the rate limiter.
  They only ever receive their own filtered view, so they can't see your hole cards.
- **No client changes.** NPCs are ordinary players in `lobbyJoined`, `positions` and
  `tableUpdate`, plus an `npc: true` flag so the client can give them a teal name tag.
- **The tests prove it.** The simulation test asserts the server never rejected an NPC message
  as malformed or rate-limited.

Messages to NPCs skip JSON entirely: `Transport.deliver()` hands over the object, so six NPCs
don't re-parse fifteen position broadcasts a second.

## Behavior: a small state machine

When idle, a patron picks an activity by weight (`activities.ts`): a table 45%, the bar 15%,
mingling 12%, a couch 10%, watching TV 10%, wandering 8%. If the choice isn't possible (no free
seat, nobody to talk to), it falls back to wandering.

```
                 ┌──▶ seated    (table: play a few rounds)
idle ──▶ walking ├──▶ lounging  (stool: order 1–2 drinks and sip them; couch: watch, laugh)
  ▲              ├──▶ hanging   (at a TV spot, facing it; or next to a friend, chatting)
  │              └──▶ (random spot)
  └────────────── time's up (and the drink is finished) ◀──────────┘
```

- **Lounging** uses the same `perch` message a real player sends with E, so the server checks
  distance, that the seat is free, and charges the drink to the NPC's own pocket money.
- **Hanging** turns the patron with a zero-length `move` (the server accepts a new facing with
  no distance), then sends the odd emote or one of a few original chat lines.
- **Claims:** before walking to a stool, couch seat or TV spot, a patron claims it in a set
  shared by the lobby's patrons, so two never head for the same place.

- **Walking** uses the shared `stepMovement()`, the same function your client uses, at 60%
  of player speed. If it gets stuck for a second, it gives up and picks something else.
- **Seated**, every tick it asks: "given my view of this table, is there something I should do?"
  If so, it waits a random 1–3 s "thinking" pause, then decides again using the newest state and
  acts. NPCs never run down a turn timer.

## Decisions: pure, testable strategy functions

`strategy.ts` holds pure functions of (view, random):

| Game      | Strategy                                                                                                                                                           |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Hold'em   | 0–1 hand strength (preflop formula; after the flop by made-hand category, discounting board pairs and "playing the board") vs pot odds, plus noise and rare bluffs |
| Blackjack | Simplified basic strategy: split A/8, double 10–11, the standard hit/stand chart, soft hands                                                                       |
| Roulette  | Mostly even-money outside bets, sometimes a lucky number                                                                                                           |
| Slots     | The machine minimum, occasionally double                                                                                                                           |

Because they're pure, a fuzz test can throw hundreds of random spots at the poker strategy and
check that only legal actions ever come out.

## Fairness rules: NpcDirector

One director per lobby:

- **Population:** a crowd of up to 12 NPCs with real players present, one fewer per real player
  (never below 3), spawned 2.5 s apart. None at all when no real player is in the lobby.
- **A seat of each kind stays free.** NPCs never take the last bar stool or couch seat, counting
  patrons already walking to one. They stop ordering above 40 tipsiness, so they never nap.
- **Half a table at most.** Checked when choosing a table **and again on arrival**. The
  10-minute simulation caught two NPCs walking to the same table while each saw a free "NPC
  slot", then both sitting.
- **Yielding:** if a real player stands next to a table with no free seat, an NPC there stands
  up at once. Slot machines are only used when no real player is within 8 units.
- **Capacity:** lobbies count only real players toward the 24-player limit and matchmaking.

## Testing a living system

`npc.test.ts` runs a 10-minute session at 15 ticks per second with a fake clock and a seeded
random source, so every run is identical. It takes well under a second. It asserts:

- no multi-seat table was ever more than 50% NPCs
- no NPC took 3.5 s or more on a Hold'em turn
- real hands were played, and the server never rate-limited or rejected an NPC message

A second 15-minute simulation checks the crowd: patrons used stools and couches, stood at the
TVs, never shared a seat, always left one of each seat free, paid for their drinks, never passed
out, and the server rejected none of their messages.

In one run the patrons played 9 Hold'em hands, 67 blackjack rounds, 12 roulette spins and 109
slot spins, with zero errors from the server.
