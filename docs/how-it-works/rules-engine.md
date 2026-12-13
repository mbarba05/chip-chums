# How the rules engine works

All game rules live in `packages/shared` as **pure functions**. They take the current state and an
action and return a new state. They never read the clock, open a socket or call `Math.random()`.
That design gives three things:

1. **Testability.** Over 130 unit tests run in under a second, including fuzz tests that play
   thousands of random hands.
2. **Replayability.** Given the same seed and the same actions, a hand always plays out the same
   way. Every bug report can be reproduced exactly.
3. **One source of truth.** The server runs these functions to decide what happens. The client
   imports the same code to show only legal buttons and preview results.

## Seeded randomness (`core/rng.ts`)

A seed string is hashed to 128 bits with **cyrb128**, which seeds the **sfc32** generator.
`rng.int(n)` uses **rejection sampling**: a plain `x % n` would make small numbers slightly more
likely whenever 2³² isn't a multiple of `n`. Shuffling is **Fisher–Yates**, which makes all
52! deck orders equally likely. Tests check the distribution statistically.

## Provably fair dealing (`core/fairness.ts`)

Commit–reveal:

1. The server picks a secret seed and publishes `SHA-256(seed)` before dealing.
2. The deck is shuffled deterministically from that seed.
3. After the hand, the seed is revealed. Anyone can hash it, compare it to the commitment, then
   rebuild the deck with `deckFromSeed(seed)` and check every card.

The server can't swap the deck mid-hand without the hash changing. Players can't predict cards
because SHA-256 can't be reversed.

### Verifying a round (`core/verify.ts`)

A matching hash proves only that the seed was fixed in advance. It doesn't prove that the seed
was actually used. So `verify.ts` replays a finished round from its revealed seed with the
same shuffle code the server used, and checks it against what players saw:

- **Hold'em:** hole cards go out one at a time starting left of the dealer, then burn + flop,
  burn + turn, burn + river. That fixes each visible card's index in the deck: with n players,
  hole card r of the k-th player dealt to is `deck[r·n + k]`, and the board is
  `deck[2n + 1, 2, 3, 5, 7]`. Hidden opponent cards are skipped.
- **Blackjack:** the order of hits depends on players' choices, so the check is that all the
  cards dealt are exactly the top of the six-deck shoe.
- **Roulette, slots and craps:** the seed's first draws reproduce the pocket, the three reel
  stops, or the two dice. Craps uses a new seed for every roll.

Tests play real hands with the engines, then catch a swapped card or a wrong seed. The server's
fairness tests replay the actual revealed seeds for all four games, and the **🔍 Verify** button
in the game runs these checks in the browser.

## Poker hand evaluation (`poker/handEvaluator.ts`)

Each 5-card hand becomes one integer:

```
score = category·15⁵ + r1·15⁴ + r2·15³ + r3·15² + r4·15 + r5
```

`category` runs from 0 (high card) to 8 (straight flush). `r1…r5` are tie-break ranks in order
of importance. For example, a full house is `[trips, pair]`. Comparing hands is then just
comparing numbers. For 7 cards we try all **C(7,5) = 21** subsets and keep the best.

Interesting edge case: **A-2-3-4-5** (the "wheel") is a straight with 5 as the high card, but
**K-A-2-3-4** is not a straight.

## Side pots (`poker/pots.ts`)

A player can only win from each opponent as much as they themselves put in. The engine sorts
the distinct all-in amounts and slices the money into layers:

```
A all-in 50, B all-in 100, C calls 100
main pot: 50 × 3 = 150   (A, B, C can win)
side pot: 50 × 2 = 100   (only B, C)
```

Ties split a pot. Odd chips go to the winner closest to the dealer's left.

## Hold'em state machine (`poker/holdem.ts`)

`startHand → applyAction → applyAction → … → isComplete`. Notable rules:

- **Heads-up blinds:** with two players, the dealer posts the small blind and acts first before
  the flop.
- **Minimum raise:** a raise must be at least the size of the previous raise.
- **Short all-in:** an all-in smaller than a full raise doesn't re-open raising for players who
  already acted (`raiseLocked`). A fuzz test caught a bug here (see the git history).
- **Run-outs:** when nobody can bet any more, the engine deals the remaining board automatically.

## Casino math: roulette, slots and craps

- **Roulette:** summing every bet type's return over all 37 pockets gives exactly 36 chips
  back per 37 staked. That's a 2.7% house edge on every bet, verified by a test.
- **Slots:** the reels are plain data (a 21-symbol strip per reel), so `theoreticalRtp()`
  enumerates all 9,261 outcomes and computes the exact return to player: **94.8%**. A test
  pins it, and a 300k-spin simulation confirms real play converges on it.
- **Craps** (`craps/craps.ts`): pass line and come bets win on 7 or 11 and lose on 2, 3 or 12;
  any other total becomes the point, which has to come again before a 7. Don't pass and don't
  come are the reverse, except a 12 is a push. The field is one roll (2 pays double, 12 triple)
  and odds pay true odds, up to 3× the line bet. A test plays every bet over all 36 rolls (and
  every roll after that, until the bet is decided) and gets the exact house edges: pass 1.41%,
  don't pass 1.36%, field 2.78%, odds 0%. Place bets (6/8 1.52%, 5/9 4%, 4/10 6.67%),
  hardways (6/8 9.09%, 4/10 11.11%) and one-roll bets (any 7 16.67%, any craps 11.11%, 2/12
  13.89%, 3/11 11.11%, horn 12.5%, C&E 11.11%) are pinned the same way. Place bets and hardways
  are off on the come-out unless working; horn and C&E are split into equal parts, so they're bet
  in 4s and 2s. Buy and lay bets pay true odds less a 5% commission taken on wins (4/10 1.67%,
  5/9 2%, 6/8 2.27%), Big 6/8 9.09%, hop bets 11.11% (two different dice) and 13.89% (a pair).
  Odds follow the common 3-4-5× limit.

## Blackjack (`blackjack/blackjack.ts`)

The dealer stands on soft 17, blackjack pays 3:2, and players can double or split.
`handTotal` counts aces as 11 and drops them to 1 one at a time while the hand is over 21.
Whether a total is **soft** (an ace still counted as 11) decides the dealer's soft-17 rule.
