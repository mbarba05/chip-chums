# How the multiplayer server works

The server is a Node.js process that speaks JSON over WebSockets. It's **authoritative**: it owns
every player's position, chips and game state, and clients only send requests.

## Two layers

```
 ws library ──▶ wsServer.ts ──▶ GameServer ──▶ LobbyManager ──▶ Lobby ──▶ Tables
 (sockets)      (transport)     (logic, no sockets)
```

- `wsServer.ts` is a thin adapter. It caps message size (4 KB), rejects binary frames, runs the
  15 Hz tick and drops dead connections with a ping/pong heartbeat.
- `GameServer` holds all the logic but never touches a socket. Tests drive it with `FakeClient`
  and a fake clock, so ~60 server tests run in well under a second. A separate end-to-end test
  checks the real WebSocket path.

## Message flow

1. **Handshake.** The client sends `hello` with its protocol version, name and avatar. An outdated
   client gets a clear "please update" error and is disconnected.
2. **Validation.** Every message is parsed with a Zod schema (`shared/src/protocol`). Bad JSON,
   unknown types, negative bets, NaN positions and over-long names are rejected before any game
   code runs.
3. **Rate limiting.** A per-connection token bucket (burst 40, 25/s) drops floods before parsing.
   Persistent flooders are disconnected.

## Lobbies: online and private

- **Play Online** (`joinPublic`) fills the busiest public lobby with room, so players land
  somewhere lively, and opens a new instance when all are full.
- **Private Lobby** (`createPrivate`) gets a 6-character invite code from an alphabet without
  look-alike characters. `joinPrivate` accepts the code in any case, or a full invite link.
- Empty lobbies are deleted.

## Movement: client prediction plus server validation

The client moves its character immediately, so controls feel instant, and sends `move` updates.
The server accepts a move only if:

- the distance is possible at max walk speed for the time elapsed (plus a small jitter allowance)
- the destination is inside the walls and not inside a table

Otherwise it sends a `correction` and the client snaps back. Accepted moves are **batched**: on
each tick the server sends one `positions` message per lobby with everyone who moved. Bandwidth
then depends on the tick rate, not on how often clients send.

## Tables

Each lobby creates its tables from the data-driven layout (`shared/src/world/layout.ts`). A
`Table` base class handles seating and broadcasting; each game subclass drives the pure rules
engine.

- **You must be next to a table** (server-side position) to sit.
- **Hidden information is filtered per player.** Opponents' hole cards and the dealer's hole card
  are sent as `null`, the deck is never sent, and action buttons go only to the player whose
  turn it is.
- **Chips are taken when risked.** A Hold'em hand moves your wallet onto the table and pays the
  final stack back. Walking away mid-hand can't free chips that are still in play.
- **Timers keep games moving.** These run on the server tick (no `setTimeout`), so tests can
  fast-forward time. Players who time out are auto-checked, folded or stood; players who leave
  are folded.
- **Provably fair.** Every hand, round and spin publishes `SHA-256(seed)` first and reveals the
  seed afterwards.

## Running it

```bash
npm run server   # starts ws://localhost:8080 with auto-reload
```
