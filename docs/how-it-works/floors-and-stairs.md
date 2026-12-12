# How the second floor and the stairs work

Interview notes on Phase 8c: `shared/src/world/movement.ts`, `client/src/world/upstairs.ts`.

## The data: a `level` on everything

Instead of a second layout for upstairs, everything in the one layout says which floor it's on:

```ts
{ id: 'poker-3', game: 'holdem', x: -6, z: 4, ..., level: 1 }   // VIP Hold'em, upstairs
{ x: -7.4, z: 4, r: 2.2, level: 1 }                             // its obstacle
```

Leaving `level` out means the ground floor, so every existing table, seat and obstacle kept
working untouched. The layout also lists its `floors` (each with a height and its `holes`, like
the stairwell) and its `stairs` (a rectangle, which way is up, and which floors it joins).

## Positions stay 2D: height is computed, never sent

A player is `(x, z, level)`. Height comes from where you stand:

```
heightAt(x, z, level) = on the stairs?  bottom + (top - bottom) × progress
                        otherwise       the floor's height
```

Because both sides compute height from the same function, the protocol only gained a `level`
field (on positions, corrections and player snapshots). Old clients ignore it, so the protocol
stayed at v2.

## The movement rules

`tryMove(from, to)` is the single rule the client predicts with and the server enforces:

- On a floor: inside the bounds, outside that floor's obstacles and holes.
- **Stepping onto the stairs** is only allowed through the bottom end from the lower floor, or
  the top end from the upper floor. The long sides have railings.
- **On the stairs**, you count as being on the upper floor once you're past halfway.
- **Stepping off** is only allowed past an end, onto that end's floor.

A bug the tests caught before players did: the client steps every frame but sends ~15 positions
a second. Judging "did you come in through the end?" by the step's _start point_ rejected
slightly diagonal steps whose start was just beside the stairs, so you'd get snapped back. The
rule now uses **where the step crosses the end's line**, which gives the same answer however
often positions are sampled.

## Drawing it: one group per floor, and a cutaway

Each floor is a `THREE.Group` raised to its height; tables, lamps, couches and TVs are added to
their floor's group with their usual `(x, 0, z)` positions. The upper floor is a slab with the
stairwell cut out (`slabPieces` splits the rectangle around holes), shorter walls and railings.

The camera looks down from above, so the upper floor would hide the ground floor. Like a
building cutaway in a life-sim game, **floors above you are hidden** (and other players up
there with them, unless they're on the stairs). When you're upstairs, the floor below is
covered by the slab anyway, so its lamp lights are switched off. That brought the frame rate
upstairs back to the ground floor's.

## NPCs on the stairs

NPC walks carry a target floor. `nextWaypoint()` returns the target on the same floor, otherwise
the near end of the stairs, then the far end. Two loops the long simulation caught:

- NPCs turned back just before the first step: "at the stairs" was a small circle short of it.
- After climbing, the straight line to their table ran back onto the top step. NPCs that aren't
  changing floors now sidestep away from the stairs' center line instead of stepping onto them.

The crowd test checks that patrons reach the upper floor and play its VIP tables.

## Jumping

Space hops (0.55 s, about 1 unit high). It's only for show: the server doesn't change your
position, it just tells everyone else (`jumped`), at most every 600 ms and never while seated.
