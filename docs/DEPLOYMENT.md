# Deploying Chip Chums

There are three pieces. Each one works without the others:

| Piece         | Where                       | How it ships                                                |
| ------------- | --------------------------- | ----------------------------------------------------------- |
| Website       | GitHub Pages                | `.github/workflows/pages.yml` on every push to `main`       |
| Desktop app   | GitHub Releases             | `.github/workflows/release.yml` when a `v*` tag is pushed   |
| Online server | Fly.io (or any Docker host) | `.github/workflows/deploy-server.yml` once a token is added |

With no online server, the website and the desktop app **play offline**: the game server runs
inside the page in a Web Worker, with NPC patrons, and saves on the device. Online play (friends
and private lobbies) turns on once a server is hosted and its address is set.

## Website (GitHub Pages)

1. Repository → Settings → Pages → Source: **GitHub Actions**. (Done for this repo.)
2. Every push to `main` rebuilds the site at `https://<user>.github.io/chip-chums/`.

## Desktop app (GitHub Releases)

```bash
git tag v0.7.0
git push origin v0.7.0
```

The release workflow builds `Chip-Chums-Setup-<version>.exe` (Windows) and an AppImage (Linux)
on GitHub's runners and attaches them to a release for that tag. To build locally, run
`npm run desktop:dist` (output in `packages/desktop/release/`). To run the app from source, use
`npm run desktop`.

The installer isn't code-signed, so Windows SmartScreen shows "Windows protected your PC" the
first time. Click **More info → Run anyway**. Signing needs a paid certificate. It's on the
roadmap for a Steam release.

## Online server

The server is a single Docker image (see `Dockerfile`). It needs:

- **WebSockets** (any host that supports them)
- **A persistent disk** at `/data` for the SQLite accounts file
- `PORT` (default 8080), `DB_PATH` (default `/data/chip-chums.db`) and `NPCS` (`off` disables
  NPC patrons)

It answers `GET /health` with `{"ok":true,"protocol":2,"players":0}` for health checks.

### Fly.io (recommended: config included)

Fly.io supports WebSockets and volumes, and the included `fly.toml` stops the machine when
nobody is connected, so a hobby server costs very little. Fly asks for a payment card.

```bash
# one time
fly auth signup                      # or: fly auth login
fly launch --copy-config --no-deploy # pick a unique app name, e.g. chip-chums-yourname
fly volumes create chip_chums_data --size 1
fly deploy
```

Then connect everything to it:

1. **Website and desktop app:** add a repository _variable_ `SERVER_URL` =
   `wss://<your-app>.fly.dev` (Settings → Secrets and variables → Actions → Variables). The
   next Pages deploy and the next release pick it up.
2. **Automatic server deploys:** run `fly tokens create deploy` and add the result as a
   repository _secret_ named `FLY_API_TOKEN`. After that, every change to the server or shared
   code on `main` redeploys it.

### Any other Docker host

Render, Railway, Koyeb or your own VPS all work. Build from the `Dockerfile`, expose port 8080,
mount a disk at `/data`, and set `SERVER_URL` as above. Hosts without a persistent disk (like
Render's free tier) will reset accounts on every deploy.

### Running the server image locally

```bash
docker build -t chip-chums-server .
docker run -p 8080:8080 -v chip-chums-data:/data chip-chums-server
```
