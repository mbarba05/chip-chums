/**
 * Chip Chums on Cloudflare: a Worker in front of one Durable Object.
 *
 * The Worker routes every WebSocket to the "casino" Durable Object, which
 * runs the same GameServer as the Docker server and the offline mode. A
 * Durable Object is a single-threaded instance with its own SQLite
 * database, so it can hold game state in memory like a normal server.
 * Cloudflare's free plan includes them: no machine to rent, no sleep, TLS
 * included.
 */
import {
  GameServer,
  PROTOCOL_VERSION,
  SERVER_CONFIG,
  modAccounts,
  oddsApiFeed,
} from '@chip-chums/server/portable';
import { DurableObject } from 'cloudflare:workers';
import { durableSqlStore } from './durableStore';

export interface Env {
  CASINO: DurableObjectNamespace<Casino>;
  /** The sportsbook's odds feed key (a secret: `wrangler secret put ODDS_API_KEY`). */
  ODDS_API_KEY?: string;
  /** Account ids that get the mod menu, comma-separated (`wrangler secret put MOD_ACCOUNTS`). */
  MOD_ACCOUNTS?: string;
}

/** With bets waiting on games and nobody online, wake this often to settle them. */
const SETTLE_EVERY_MS = 3 * 60 * 60 * 1000;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const casino = env.CASINO.get(env.CASINO.idFromName('casino'));
    if (request.headers.get('Upgrade')?.toLowerCase() === 'websocket') {
      return casino.fetch(request);
    }
    if (url.pathname === '/health' || url.pathname === '/') {
      return json({ ok: true, protocol: PROTOCOL_VERSION, players: await casino.playerCount() });
    }
    return new Response('Not found', { status: 404 });
  },
} satisfies ExportedHandler<Env>;

export class Casino extends DurableObject<Env> {
  private readonly game: GameServer;
  private ticker: ReturnType<typeof setInterval> | undefined;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.game = new GameServer({
      npcs: true,
      mods: modAccounts(env.MOD_ACCOUNTS),
      store: durableSqlStore(ctx.storage),
      sportsFeed: env.ODDS_API_KEY ? oddsApiFeed(env.ODDS_API_KEY) : null,
    });
  }

  /**
   * Woken by the alarm while nobody's online: settle sports bets on games that are over (so
   * winners are paid when they next log in, even days later), then sleep again.
   */
  override async alarm(): Promise<void> {
    await this.game.settleSports();
    this.game.saveAccounts();
    if (this.ticker === undefined) this.scheduleSettle();
  }

  private scheduleSettle(): void {
    if (this.game.sportsWaiting) void this.ctx.storage.setAlarm(Date.now() + SETTLE_EVERY_MS);
  }

  playerCount(): number {
    return this.game.playerCount;
  }

  override fetch(request: Request): Response {
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Expected a WebSocket', { status: 426 });
    }
    const { 0: client, 1: socket } = new WebSocketPair();
    socket.accept();
    const session = this.game.connect({
      send: (text) => {
        try {
          socket.send(text);
        } catch {
          // already closed
        }
      },
      close: (code, reason) => socket.close(code ?? 1000, reason ?? ''),
    });
    socket.addEventListener('message', (e) => {
      if (typeof e.data !== 'string') return socket.close(1003, 'text messages only');
      if (e.data.length > SERVER_CONFIG.maxPayloadBytes) return socket.close(1009, 'too big');
      this.game.receive(session, e.data);
    });
    const gone = () => {
      this.game.disconnect(session);
      this.idleCheck();
    };
    socket.addEventListener('close', gone);
    socket.addEventListener('error', gone);
    this.startTicking();
    return new Response(null, { status: 101, webSocket: client });
  }

  /**
   * The game ticks (positions, timers, NPCs, saves) only while someone is
   * connected. With nobody online, the object goes quiet and Cloudflare
   * unloads it, which keeps it well inside the free plan's daily limits.
   */
  private startTicking(): void {
    this.ticker ??= setInterval(() => {
      this.game.tick();
      this.idleCheck();
    }, 1000 / SERVER_CONFIG.tickRate);
  }

  private idleCheck(): void {
    if (this.ticker === undefined || this.game.playerCount > 0) return;
    clearInterval(this.ticker);
    this.ticker = undefined;
    this.game.saveAccounts();
    this.scheduleSettle();
  }
}
