# How accounts and saving work

Interview notes on `packages/server/src/accounts` and the cashier.

## Guest accounts: the token is the login

Asking for an email and password before someone can try a party game loses most players. So
there's no sign-up:

1. On a first visit, `hello` has no token. The server creates an account and replies with a
   `welcome` holding a fresh token: 32 random bytes from `crypto.randomBytes`, base64url.
2. The browser saves the token in `localStorage` and sends it in every later `hello`.
3. The server hashes the token and looks the hash up. If it matches, you're back with your
   chips, cash and stats. If not (cleared storage, another browser), you get a new account.

The database stores **only SHA-256(token)**. Anyone who copies the database file still can't
sign in as anyone. A test reads the raw database bytes to check that the token itself never
reaches disk.

SHA-256 is fine here, where a password would need bcrypt or argon2. A slow hash is there to
stop guessing of low-entropy human passwords. A 256-bit random token can't be guessed either
way, so a fast hash loses nothing.

**One connection per account.** If the same token signs in again (a second tab), the older
connection gets a `signed_in_elsewhere` error and is closed with code 4009. Without this, two
tabs could both spend the same chips, and their saves would race.

## Who owns the chips?

Before this phase, chips were a number on the connection's `Session`. Now they belong to a
`PlayerAccount`, and the session points at it:

```
Session (one per connection) ──▶ PlayerAccount (one per player, cached while live)
   chips getter/setter ────────────▶ chips, cash, stats, dirty flag
```

- **Table code didn't change.** `session.chips -= bet` still works: the setter forwards to the
  account. The account checks the new value is a non-negative integer, marks itself dirty and
  sends its owner a `wallet` message. That one message replaced the "your chips changed"
  messages each table used to send itself.
- **Reconnects keep winnings.** If your connection drops mid-hand, the hand finishes without you
  and pays the account. Reconnect with your token and you get the same in-memory account, so
  the payout is there, and the `wallet` message goes to your new connection. There's a test for
  exactly this case.

## Saving: write-behind, crash-safe

Writing to disk on every bet would mean hundreds of writes a second on a busy server. Instead:

- A balance change only marks the account **dirty**.
- Every 2 seconds the game loop writes all dirty accounts in **one transaction**. It also saves
  on shutdown, and right before the leaderboard is read.
- When the last connection to an account closes and it's saved, it leaves the cache.

What about chips that are **on a table** when the server dies? A blackjack bet has left your
wallet but hasn't been paid back yet. If we saved only the wallet, a crash would eat the bet.
So each table reports `inPlay(account)` (your Hold'em stack and the chips you've put in, or your
unsettled bets) and the save writes `wallet + inPlay`. After a crash, you have exactly what you
had before the hand: the hand is called off rather than lost.

The worst a crash can do is lose the last 2 seconds of results, and it can't create or destroy
chips mid-round.

The database also guards itself:

- `CHECK (chips >= 0)` and `CHECK (cash >= 0)`, so a bug can't save a negative balance
- **WAL mode**, so a crash mid-write leaves the last good save
- **Schema migrations** numbered with `PRAGMA user_version`, applied in order on startup

## Two currencies and the cashier

- **Chips** are what you bet at the tables.
- **Cash** is general in-game money. Today you start with some; later, jobs pay it and shops
  take it (see [FUTURE.md](../FUTURE.md)).

Keeping them separate means a future job or shop never has to reach into the table economy.
The **cashier** links the two at a 1:1 rate, both ways, up to 100,000 per trade.

The cashier is a **station** in the layout data, like a table: it has a position and an
interaction radius. The server only accepts an `exchange` from a player standing at the counter,
and not while seated at a table. The same `exchange()` function in `shared` decides the result
on the server and drives the limits in the client UI. The attendant behind the counter is
scenery that each client draws: it greets you as you walk up and cheers when you trade.

Every grant and trade is written to a **ledger** table (signup, daily, buyChips, cashOut), so
any balance can be explained after the fact.

## Daily bonus

Your first visit each UTC day adds 500 free chips. You don't get it on the day you sign up,
because the starting chips already cover that. The day is stored as a number
(`Math.floor(ms / 86_400_000)`), so the check is a single comparison with no time-zone
surprises.

## Leaderboard

The top 10 real players by **chips + cash**. NPCs never have accounts, so they never appear.
The server saves dirty accounts first, so the board includes the round you just played. An
index on `chips + cash` keeps the query fast.
