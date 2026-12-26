import type { GunId } from '@chip-chums/shared';
import {
  DRINKS,
  SOBER,
  levelAt,
  type DrinkId,
  type DrinkStatus,
  type Intoxication,
  type JobId,
} from '@chip-chums/shared';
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
  /** Which floor the player is on (0 is the ground floor). */
  level = 0;
  lastJumpAt = 0;
  /** Slapped flat: until then (server time) they're down, and their moves are ignored. */
  knockedUntil = 0;
  /** The gun they've got out (see combat.ts). */
  gun: GunId | null = null;
  lastSlapAt = 0;
  /** Server time (ms) of the last accepted movement update. */
  lastMoveAt = 0;
  /** Messages refused in a row by the rate limiter. */
  strikes = 0;
  /** AI patron run by the server rather than a connected player. */
  isNpc = false;
  /** The job they're on a shift at, if any (everyone sees them in its uniform). */
  job: JobId | null = null;
  /** The car this player is driving, if any. */
  carId: string | null = null;
  /** Whose home they're in (that player's session id), if any. */
  homeOf: string | null = null;
  /** The bar stool or couch this player is sitting on, if any. */
  perchId: string | null = null;
  /** Scratch-off tickets bought but not yet scratched: what each one won. */
  tickets = new Map<string, { ticket: string; prize: number }>();
  /** The drink in hand, if any. */
  drink: { id: DrinkId; sipsLeft: number } | null = null;
  /** Food in hand, if any (instead of a drink: one thing in your paw), and the bites left. */
  food: { stall: string; item: string; bites: number; bitesLeft: number } | null = null;
  lastBiteAt = 0;
  intoxication: Intoxication = SOBER;
  /** Napping (passed out) until this server time, or 0. */
  asleepUntil = 0;
  lastSipAt = 0;
  /** Switched on in the mod menu: super speed, and never getting hurt. */
  modSpeed = false;
  modSturdy = false;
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

  asleep(now: number): boolean {
    return now < this.asleepUntil;
  }

  /** How drunk, right now (wears off over time). */
  drunkLevel(now: number): number {
    return levelAt(this.intoxication, now);
  }

  get drinkStatus(): DrinkStatus {
    const d = this.drink;
    return {
      held: d ? { drink: d.id, fill: d.sipsLeft / DRINKS[d.id].sips } : null,
      food: this.food
        ? {
            stall: this.food.stall,
            item: this.food.item,
            fill: this.food.bitesLeft / this.food.bites,
          }
        : null,
      intoxication: this.intoxication,
      asleepUntil: this.asleepUntil,
    };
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
