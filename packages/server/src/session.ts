import type { Avatar, ServerMessage } from '@chip-chums/shared';
import { SERVER_CONFIG } from './config';
import { TokenBucket } from './rateLimiter';

/** Minimal transport the game server needs; implemented by WebSockets (or fakes in tests). */
export interface Transport {
  send(text: string): void;
  close(code?: number, reason?: string): void;
  /**
   * Optional in-process delivery. Server-run NPCs receive message objects
   * directly instead of paying to stringify and re-parse every broadcast.
   */
  deliver?(message: ServerMessage): void;
}

/** One connected player. */
export class Session {
  name: string | null = null;
  avatar: Avatar | null = null;
  lobbyId: string | null = null;
  tableId: string | null = null;
  x = 0;
  z = 0;
  rotY = 0;
  /** Server time (ms) of the last accepted movement update. */
  lastMoveAt = 0;
  /** Messages refused in a row by the rate limiter. */
  strikes = 0;
  /** AI patron run by the server rather than a connected player. */
  isNpc = false;
  readonly limiter: TokenBucket;

  constructor(
    readonly id: string,
    public chips: number,
    private readonly transport: Transport,
    now: number = Date.now(),
  ) {
    this.limiter = new TokenBucket(
      SERVER_CONFIG.rateLimit.burst,
      SERVER_CONFIG.rateLimit.perSecond,
      now,
    );
  }

  /** True once the player has completed the hello handshake. */
  get ready(): boolean {
    return this.name !== null;
  }

  send(message: ServerMessage): void {
    if (this.transport.deliver) this.transport.deliver(message);
    else this.transport.send(JSON.stringify(message));
  }

  close(code?: number, reason?: string): void {
    this.transport.close(code, reason);
  }
}
