# Deploying Chip Chums

There are three pieces. Each one works without the others:

| Piece         | Where                       | How it ships                                                |
| ------------- | --------------------------- | ----------------------------------------------------------- |
| Website       | GitHub Pages                | `.github/workflows/pages.yml` on every push to `main`       |
| Desktop app   | GitHub Releases             | `.github/workflows/release.yml` on every push to `main`     |
| Online server | Cloudflare (free) or Docker | `.github/workflows/deploy-server.yml` once a token is added |

With no online server, the website and the desktop app **play offline**: the game server runs
inside the page in a Web Worker, with NPC patrons, and saves on the device. Online play (friends
and private lobbies) turns on once a server is hosted and its address is set.

## Website (GitHub Pages)

1. Repository → Settings → Pages → Source: **GitHub Actions**. (Done for this repo.)
2. Every push to `main` rebuilds the site at `https://<user>.github.io/chip-chums/`.

## Desktop app (GitHub Releases)

Every push to `main` that changes the game (not just docs) builds `Chip-Chums-Setup-<version>.exe`
(Windows) and an AppImage (Linux) on GitHub's runners and publishes them as a new release. The
version is `MAJOR.MINOR` from `packages/desktop/package.json` plus the workflow's run number, so
it always goes up; bump `MINOR` there for a new phase. A release can also be started by hand
from Actions → **Release** → Run workflow.

**Installed apps update themselves.** The app checks the latest release when it starts and
every hour, downloads a newer version in the background (only the changed blocks), and offers
to restart. If you pick "Later", it installs when you quit. Apps from before 0.8 don't have the
updater: install the latest version once by hand.

To build locally, run
`npm run desktop:dist` (output in `packages/desktop/release/`). To run the app from source, use
`npm run desktop`.

The installer isn't code-signed, so Windows SmartScreen shows "Windows protected your PC" the
first time. Click **More info → Run anyway**. Signing needs a paid certificate. It's on the
roadmap for a Steam release.

## Online server: free on Cloudflare (recommended)

`packages/edge` runs the game server on **Cloudflare Workers + Durable Objects**. It's the same
GameServer as everywhere else, inside a single Durable Object that keeps the game in memory and
saves accounts in its built-in SQLite.

- **$0.** Durable Objects are on Cloudflare's free plan.
- **No sleeping.** It wakes in milliseconds, unlike free Node hosts that take about a minute.
- **Accounts persist.** Storage survives restarts and deploys.
- **TLS included.** You get a `wss://` address that works from the HTTPS website.

### First deploy (about 5 minutes)

1. Create a free account at https://dash.cloudflare.com/sign-up. The free Workers plan
   shouldn't ask for a payment card.
2. Pick your free `workers.dev` subdomain when asked (Workers & Pages → Overview).
3. From the repo:

   ```bash
   npx wrangler login                 # opens the browser to approve
   npm run deploy -w @chip-chums/edge # prints https://chip-chums.<subdomain>.workers.dev
   ```

4. Open `https://chip-chums.<subdomain>.workers.dev/health`. It should say `"ok":true`.
5. Point the game at it. On GitHub, go to Settings → Secrets and variables → Actions →
   **Variables** and add `SERVER_URL` = `wss://chip-chums.<subdomain>.workers.dev`. Then go to
   Actions → **Deploy website** → Run workflow. The website now has Play Online and private
   lobbies. The desktop app gets it in the next release (the next push to `main`).

### The mod menu (optional)

Chosen accounts can have a menu of testing shortcuts (the `` ` `` key): cash and chips, going
straight to places, super speed and no damage. The server checks the account on every command.
An account's id is at the bottom of its 🏆 panel. Give the server the ids, comma-separated:

```sh
cd packages/edge
npx wrangler secret put MOD_ACCOUNTS
```

For the Node server, put `MOD_ACCOUNTS=...` in `packages/server/.env` (not in git). Unset,
nobody has the menu; offline play never does.

### The sportsbook's odds (optional)

The sportsbook bets on real NFL games. It gets the games, odds and final scores from
[The Odds API](https://the-odds-api.com) (free plan, no card; about 500 credits a month, and
the server uses roughly 200–300). Sign up, then give the server the key as a secret (it's
never in the code):

```sh
cd packages/edge
npx wrangler secret put ODDS_API_KEY
```

Without a key the sportsbook stays closed. For the Node server, set the `ODDS_API_KEY`
environment variable instead.

### Automatic deploys (optional)

In Cloudflare, go to My Profile → API Tokens → Create Token → template **Edit Cloudflare
Workers**. Add it as the repository **secret** `CLOUDFLARE_API_TOKEN`. Then add your account ID
(Workers & Pages → Overview, right side) as the secret `CLOUDFLARE_ACCOUNT_ID`. After that,
every change to the server code on `main` redeploys it.

### Free plan limits

From Cloudflare's Durable Objects pricing page (they reset daily at 00:00 UTC):

| Limit            | Free plan       | What uses it                                                      |
| ---------------- | --------------- | ----------------------------------------------------------------- |
| Requests         | 100,000 / day   | Each connection; incoming WebSocket messages count 20 per request |
| Duration         | 13,000 GB-s/day | Time the casino is awake: about 28 hours a day at 128 MB          |
| SQL rows written | 100,000 / day   | Account saves (every 2 s, only for players whose balance changed) |
| SQL storage      | 5 GB total      | Accounts are tiny; this is millions of players                    |

The casino only runs while someone is connected, so a quiet day uses almost nothing. A busy day
with friends fits comfortably. If a limit is hit, new connections are refused until the daily
reset, and the menu offers **Play Offline**, so nobody is stuck.

### Testing it locally

`npm run dev -w @chip-chums/edge` starts it at `ws://localhost:8787` in Cloudflare's local
runtime. On some Windows PCs, Smart App Control blocks the unsigned `workerd.exe` runtime. CI
runs the same local runtime on Linux for every pull request, so you don't need it. Deploying
doesn't use it either.

## Other ways to host the server

The Docker image (`Dockerfile`) runs anywhere. It needs WebSockets, a persistent disk at
`/data` for the SQLite file, and optionally `PORT` (default 8080), `DB_PATH` (default
`/data/chip-chums.db`) and `NPCS=off`. It answers `GET /health`.

| Option                   | Cost                  | Catch                                                                           |
| ------------------------ | --------------------- | ------------------------------------------------------------------------------- |
| Cloudflare (above)       | Free                  | Daily request limits                                                            |
| Oracle Cloud Always Free | Free                  | Needs a card to verify; you set up the VM, firewall and TLS yourself            |
| Render free web service  | Free                  | Sleeps after 15 min (about 1 min to wake) and wipes the disk, so accounts reset |
| Fly.io (`fly.toml`)      | A few dollars a month | Needs a card                                                                    |
| Your own PC              | Free                  | Only online while it's on; needs a tunnel for a `wss://` address                |

Supabase Realtime and Photon came up as free options too. They don't fit this game: Supabase
relays messages but doesn't run a game loop, and Photon is built for Unity and C#. Either would
mean rewriting the server, which already runs free as is.

### Fly.io

```bash
fly auth signup                      # or: fly auth login
fly launch --copy-config --no-deploy # pick a unique app name
fly volumes create chip_chums_data --size 1
fly deploy
```

Set `SERVER_URL` to `wss://<your-app>.fly.dev`. Then add the token from
`fly tokens create deploy` as the secret `FLY_API_TOKEN` for automatic deploys.

### Running the server image locally

```bash
docker build -t chip-chums-server .
docker run -p 8080:8080 -v chip-chums-data:/data chip-chums-server
```
