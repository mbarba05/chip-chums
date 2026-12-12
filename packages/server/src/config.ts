/** Server tuning values. Environment variables override the defaults when deployed. */
export const SERVER_CONFIG = {
  port: Number(process.env.PORT ?? 8080),
  /** How many times per second positions are broadcast and timers checked. */
  tickRate: 15,
  /** Chips a new player starts with (persistence arrives in Phase 6). */
  startingChips: 1000,
  /** Largest accepted WebSocket message, in bytes. */
  maxPayloadBytes: 4096,
  /** Seconds between WebSocket pings used to detect dead connections. */
  heartbeatSeconds: 30,
} as const;
