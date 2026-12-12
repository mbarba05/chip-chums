/** Server tuning values. Environment variables override the defaults when deployed. */
export const SERVER_CONFIG = {
  port: Number(process.env.PORT ?? 8080),
  /** How many times per second positions are broadcast and timers checked. */
  tickRate: 15,
  /** Fastest a player may walk, in world units per second (the client walks at 6). */
  maxWalkSpeed: 7,
  /** Extra distance allowed per move to absorb network jitter. */
  moveTolerance: 0.35,
  /** Per-connection message budget: short bursts allowed, sustained floods refused. */
  rateLimit: { burst: 40, perSecond: 25 },
  /** Refused messages in a row before a flooding client is disconnected. */
  floodDisconnectAfter: 200,
  /** Chips a new player starts with (persistence arrives in Phase 6). */
  startingChips: 1000,
  /** Largest accepted WebSocket message, in bytes. */
  maxPayloadBytes: 4096,
  /** Seconds between WebSocket pings used to detect dead connections. */
  heartbeatSeconds: 30,
  /** NPC patrons keep lobbies lively; set NPCS=off to disable. */
  npcs: process.env.NPCS !== 'off',
} as const;
