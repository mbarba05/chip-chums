import type { Avatar, ServerMessage } from '@chip-chums/shared';
import { PlayerAccount } from './accounts/account';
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
  /**
   * Balances and stats. Starts as a temporary account; signing in (hello)
   * swaps in the saved one. NPCs keep their temporary account.
   */
  account: PlayerAccount;

  constructor(
    readonly id: string,
    chips: number,
    private readonly transport: Transport,
    now: number = Date.now(),
  ) {
    this.account = new PlayerAccount(null, chips, 0);
    this.account.owner = this;
    this.limiter = new TokenBucket(
      SERVER_CONFIG.rateLimit.burst,
      SERVER_CONFIG.rateLimit.perSecond,
      now,
    );
  }

  get chips(): number {
    return this.account.chips;
  }

  set chips(value: number) {
    this.account.chips = value;
  }

  get cash(): number {
    return this.account.cash;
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
