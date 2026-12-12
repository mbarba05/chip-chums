# How offline play and the desktop app work

Interview notes on `packages/server/src/offline.ts`, `packages/client/src/net/` and
`packages/desktop`.

## The problem: a game link that's sometimes dead

A portfolio game gets clicked once, by someone in a hurry. If the server is asleep (free hosts
sleep), down, or not deployed yet, that visitor sees "could not connect" and leaves. A separate
"single-player mode" with its own rules would fix that, but it would be a second engine that
drifts from the real one.

## The fix: run the real server in the page

The server was already built to be **socket-free**: `GameServer` gets messages through
`receive(session, text)` and replies through a `Transport`. Tests drive it with a fake client,
and NPCs are sessions with no socket. So the browser can host it too:

```
online:   page ──WebSocket──▶ Node: wsServer ──▶ GameServer ──▶ SQLite
offline:  page ──postMessage─▶ Web Worker    ──▶ GameServer ──▶ memory → localStorage
```

Offline play gets the same rules, validation, fairness commitments ("Verify" works offline too)
and NPC patrons, because it's the same code.

Three things tied the server to Node. Each got a portable replacement:

| Node-only                    | Replacement                                                        |
| ---------------------------- | ------------------------------------------------------------------ |
| `node:crypto` random bytes   | The `crypto` global (Web Crypto), which Node 22 and browsers share |
| `node:crypto` SHA-256 (sync) | A small pure SHA-256 in `shared`: Web Crypto's digest is async     |
| `node:sqlite`                | An `AccountStore` interface; `MemoryAccountStore` in the browser   |

The SHA-256 is tested against FIPS vectors and against `node:crypto` for every input length
from 0 to 199 bytes, which covers every padding case.

### Why a Web Worker?

The server ticks 15 times a second and runs NPC "thinking". Off the main thread, none of that
can drop a rendering frame. The worker is a tiny relay (`offlineWorker.ts`), and `Connection`
treats it as one more kind of pipe next to the WebSocket, so the game code never knows which
one it's on.

### Saving offline

`MemoryAccountStore` reports a JSON snapshot after each save (the same 2-second write-behind as
online). The worker posts it to the page, which keeps it in `localStorage`; next time the
snapshot is passed back in. Offline accounts have their **own token**, so playing offline
never replaces your online account.

### Which buttons show?

| Build                               | Menu                                     |
| ----------------------------------- | ---------------------------------------- |
| Dev server or a page on `localhost` | Online (local server) + Play Offline     |
| Built with `VITE_SERVER_URL`        | Online (that server) + Play Offline      |
| Deployed without a server URL       | **Play** (offline), online "coming soon" |

## The desktop app

`packages/desktop` is Electron around the **same built web client**. There's no app-only code
in the game.

- **`app://` instead of `file://`.** Pages loaded from `file://` have an opaque origin, which
  breaks module Web Workers and makes `localStorage` unreliable. A privileged custom scheme
  (`app://chip-chums/`) gives the page a normal origin, so offline play and saves behave
  exactly like on the web.
- **Locked down.** The page is sandboxed with context isolation and no preload, so it has no
  Node access at all. A strict Content-Security-Policy allows only the app's own files plus
  WebSockets to the game server. The window can't navigate away or open pop-ups, and the
  scheme handler refuses paths that try to escape the client folder (unit-tested).
- **Releases.** electron-builder makes an NSIS installer and a Linux AppImage. Pushing a `v*`
  tag runs `release.yml`, which builds both on GitHub's runners and attaches them to a release.

## The hosted server

For production, esbuild bundles the server and its shared code into **one file**. The Docker
image is `node:22-slim` plus that file: no `node_modules`, no compiler. CI builds the image on
every pull request, starts it, and waits for `GET /health` to answer. See
[DEPLOYMENT.md](../DEPLOYMENT.md).
