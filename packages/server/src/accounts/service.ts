/**
 * Accounts while the server runs: signing in with a saved token, the daily
 * bonus, the cashier, and writing changes to the store in batches.
 *
 * Writes are batched ("write-behind"): every balance change marks the account
 * dirty and `flush()` (called every couple of seconds, on shutdown, and before
 * reading the leaderboard) saves all dirty accounts in one transaction. That
 * keeps a busy roulette table from turning into hundreds of disk writes a
 * second, at the cost of losing at most a couple of seconds of changes if the
 * process crashes.
 */
import { createHash, randomBytes } from 'node:crypto';
import {
  ECONOMY,
  exchange,
  utcDay,
  type Avatar,
  type ExchangeDirection,
  type LeaderboardEntry,
} from '@chip-chums/shared';
import { PlayerAccount, emptyStats } from './account';
import type { AccountRow, AccountStore } from './store';

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

export interface LoginResult {
  account: PlayerAccount;
  /** The token to send back (new for a new account). */
  token: string;
  isNew: boolean;
  dailyBonus: number;
}

export class AccountService {
  /** Accounts currently in memory, by id. */
  private readonly live = new Map<string, PlayerAccount>();

  constructor(
    readonly store: AccountStore,
    private readonly newId: () => string,
    private readonly startingChips: number = ECONOMY.startingChips,
  ) {}

  /** Sign in with a saved token, or create a new account if there isn't a valid one. */
  login(token: string | undefined, name: string, avatar: Avatar, now: number): LoginResult {
    const today = utcDay(now);
    const row = token ? this.store.findByTokenHash(hashToken(token)) : undefined;
    if (!token || !row) {
      const newToken = randomBytes(32).toString('base64url');
      const account = new PlayerAccount(
        this.newId(),
        this.startingChips,
        ECONOMY.startingCash,
        name,
        avatar,
        emptyStats(),
        today, // a brand-new account already got its welcome chips today
      );
      this.store.create(toRow(account), hashToken(newToken), now);
      this.store.log(account.id!, 'signup', account.chips, account.cash, now);
      this.live.set(account.id!, account);
      return { account, token: newToken, isNew: true, dailyBonus: 0 };
    }

    // Reuse the in-memory account if it's still around (e.g. reconnecting
    // mid-hand), so chips still in play land in the same place.
    let account = this.live.get(row.id);
    if (!account) {
      account = new PlayerAccount(
        row.id,
        row.chips,
        row.cash,
        row.name,
        row.avatar,
        row.stats,
        row.lastDailyDay,
      );
      this.live.set(row.id, account);
    }
    account.name = name;
    account.avatar = avatar;
    account.markDirty();

    let dailyBonus = 0;
    if (account.lastDailyDay < today) {
      dailyBonus = ECONOMY.dailyBonusChips;
      account.lastDailyDay = today;
      account.chips += dailyBonus;
      this.store.log(row.id, 'daily', dailyBonus, 0, now);
    }
    return { account, token, isNew: false, dailyBonus };
  }

  /** Trade at the cashier. Returns an error message, or null on success. */
  exchange(
    account: PlayerAccount,
    direction: ExchangeDirection,
    amount: number,
    now: number,
  ): string | null {
    const result = exchange(account, direction, amount);
    if ('error' in result) return result.error;
    const chipsDelta = result.chips - account.chips;
    const cashDelta = result.cash - account.cash;
    account.setWallet(result.chips, result.cash);
    if (account.id) this.store.log(account.id, direction, chipsDelta, cashDelta, now);
    return null;
  }

  /**
   * Save every changed account. `inPlay` reports chips an account has on a
   * table right now (a Hold'em stack, a roulette bet): they're saved as part of
   * the balance, so if the server dies mid-hand the player keeps them, as if
   * the hand was called off.
   */
  flush(inPlay: (account: PlayerAccount) => number, now: number): number {
    const rows: AccountRow[] = [];
    for (const account of this.live.values()) {
      if (!account.dirty) continue;
      rows.push({ ...toRow(account), chips: account.chips + inPlay(account) });
      account.dirty = false;
    }
    this.store.saveMany(rows, now);
    // Forget accounts nobody is using any more.
    for (const [id, account] of this.live) {
      if (!account.owner && !account.dirty && inPlay(account) === 0) this.live.delete(id);
    }
    return rows.length;
  }

  leaderboard(limit: number, youId: string | null): LeaderboardEntry[] {
    return this.store
      .leaderboard(limit)
      .map((r) => ({ name: r.name, worth: r.worth, you: r.id === youId }));
  }

  /** Accounts in memory (for tests and diagnostics). */
  get liveCount(): number {
    return this.live.size;
  }
}

function toRow(a: PlayerAccount): AccountRow {
  return {
    id: a.id!,
    name: a.name,
    avatar: a.avatar,
    chips: a.chips,
    cash: a.cash,
    stats: a.stats,
    lastDailyDay: a.lastDailyDay,
  };
}
