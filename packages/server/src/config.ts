/** Server tuning values. Environment variables override the defaults when deployed. */
// `process` doesn't exist when the server runs in a browser worker (offline play).
const env: Record<string, string | undefined> = globalThis.process?.env ?? {};

export const SERVER_CONFIG = {
  port: Number(env.PORT ?? 8080),
  /** How many times per second positions are broadcast and timers checked. */
  tickRate: 15,
  /** Fastest a player may move, in world units per second (the client walks at 6, sprints at 9.5). */
  maxWalkSpeed: 11,
  /** Extra distance allowed per move to absorb network jitter. */
  moveTolerance: 0.35,
  /** Per-connection message budget: short bursts allowed, sustained floods refused. */
  rateLimit: { burst: 40, perSecond: 25 },
  /** Refused messages in a row before a flooding client is disconnected. */
  floodDisconnectAfter: 200,
  /** SQLite file for accounts (relative to the server's working directory). */
  dbPath: env.DB_PATH ?? 'data/chip-chums.db',
  /** How often changed accounts are written to the database. */
  saveIntervalMs: 2000,
  /** Largest accepted WebSocket message, in bytes. */
  maxPayloadBytes: 4096,
  /** Seconds between WebSocket pings used to detect dead connections. */
  heartbeatSeconds: 30,
  /** NPC patrons keep lobbies lively; set NPCS=off to disable. */
  npcs: env.NPCS !== 'off',
} as const;
