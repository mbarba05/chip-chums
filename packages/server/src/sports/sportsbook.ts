/**
 * The sportsbook on the server: keeps the board (NFL games and their prices, fetched from
 * the odds feed), takes bets, and settles them from the final scores.
 *
 * The feed's free allowance is small (about 500 credits a month), so it's fetched sparingly
 * and what came back is saved:
 * - the odds, every few hours (and only while someone's online to see them);
 * - the scores, only while a bet is waiting on a game that should be over by now.
 *
 * Settled bets are paid when their player is next online (straight away if they are): the
 * game server credits the chips and shows them how it went.
 */
import {
  checkSlip,
  settleBet,
  type GameResult,
  type SportsBet,
  type SportsBoard,
  type SportsGame,
  type SportsSide,
} from '@chip-chums/shared';
import type { AccountStore, SportsBetRow } from '../accounts/types';
import type { OddsFeed } from './oddsApi';

const HOUR = 3_600_000;

export const SPORTS_TIMING = {
  /** Fetch the odds this often. */
  oddsEveryMs: 6 * HOUR,
  /** ...or this often once the feed's allowance is running low. */
  oddsEveryLowMs: 24 * HOUR,
  /** Below this many credits left, the odds slow down; at none left, nothing is fetched. */
  lowAllowance: 60,
  /** Look for scores at most this often. */
  scoresEveryMs: HOUR / 2,
  /** A game's result is looked for from this long after kick-off (NFL games run 3+ hours). */
  resultAfterMs: 3 * HOUR,
  /** A game with no result this long after kick-off was called off: its picks are void. */
  voidAfterMs: 7 * 24 * HOUR,
  /** After a failed fetch, wait this long before trying again. */
  retryMs: HOUR / 2,
} as const;

/** Your bets on the board: the open ones and the latest settled. */
const BOARD_BETS = 15;
const ODDS_KEY = 'nfl:odds';
const SCORES_KEY = 'nfl:scoresAt';

export class Sportsbook {
  private games: SportsGame[] = [];
  private updatedAt: number | null = null;
  private scoresAt = 0;
  private remaining: number | null = null;
  private busy: Promise<void> | null = null;
  private retryAt = 0;
  /** Every bet still waiting on a game (everyone's), as in the store. */
  private readonly open = new Map<string, SportsBetRow>();

  constructor(
    private readonly store: AccountStore,
    private readonly feed: OddsFeed | null,
    private readonly newId: () => string,
    /** Bets settled: their accounts, to pay any who are online. */
    private readonly onSettled: (accountIds: ReadonlySet<string>) => void,
    /** New odds came in. */
    private readonly onBoard: () => void,
  ) {
    const cached = store.getCache(ODDS_KEY);
    if (cached) {
      try {
        const saved = JSON.parse(cached.body) as { games: SportsGame[]; remaining: number | null };
        this.games = saved.games;
        this.remaining = saved.remaining;
        this.updatedAt = cached.at;
      } catch {
        // A bad cache is no cache.
      }
    }
    this.scoresAt = store.getCache(SCORES_KEY)?.at ?? 0;
    for (const bet of store.openSportsBets()) this.open.set(bet.id, bet);
  }

  /** Is there a feed (offline play and a server with no key have none)? */
  get available(): boolean {
    return this.feed !== null;
  }

  /** Bets waiting on games: keep checking for results. */
  get waiting(): boolean {
    return this.open.size > 0;
  }

  openCount(accountId: string): number {
    let n = 0;
    for (const bet of this.open.values()) if (bet.accountId === accountId) n++;
    return n;
  }

  board(accountId: string | null, now: number): SportsBoard {
    return {
      open: this.available,
      updatedAt: this.updatedAt,
      games: this.games.filter((g) => g.start > now),
      bets: accountId ? this.store.sportsBets(accountId, BOARD_BETS).map(toBet) : [],
    };
  }

  /**
   * Place a bet (the caller has checked and taken the stake). Returns the bet, or an error.
   */
  place(
    accountId: string,
    slip: ReadonlyArray<{ gameId: string; side: SportsSide }>,
    stake: number,
    now: number,
  ): SportsBet | { error: string } {
    const checked = checkSlip(slip, stake, this.games, now);
    if ('error' in checked) return checked;
    const row: SportsBetRow = {
      id: this.newId(),
      accountId,
      placedAt: now,
      stake,
      picks: checked.picks,
      status: 'open',
      payout: 0,
      settledAt: null,
      seen: false,
    };
    this.store.addSportsBet(row);
    this.open.set(row.id, row);
    return toBet(row);
  }

  /** Check what a bet would be, without placing it (an error, or null if it's fine). */
  check(
    slip: ReadonlyArray<{ gameId: string; side: SportsSide }>,
    stake: number,
    now: number,
  ): string | null {
    const checked = checkSlip(slip, stake, this.games, now);
    return 'error' in checked ? checked.error : null;
  }

  /**
   * Fetch whatever is due: the odds when they're stale, then the scores when a bet is
   * waiting on a game that's over. Returns the fetch running, if one is.
   */
  update(now: number): Promise<void> | null {
    if (this.busy) return this.busy;
    const every =
      this.remaining !== null && this.remaining < SPORTS_TIMING.lowAllowance
        ? SPORTS_TIMING.oddsEveryLowMs
        : SPORTS_TIMING.oddsEveryMs;
    if (this.canFetch(now) && (this.updatedAt === null || now - this.updatedAt >= every))
      return this.run(now, () => this.fetchOdds(now));
    return this.settle(now);
  }

  /** Settle what can be: fetch the scores if a bet waits on a game that should be over. */
  settle(now: number): Promise<void> | null {
    if (this.busy) return this.busy;
    if (!this.dueForResults(now)) return null;
    if (this.canFetch(now) && now - this.scoresAt >= SPORTS_TIMING.scoresEveryMs)
      return this.run(now, () => this.fetchScores(now));
    // No fetching for now: still void the picks on games long since called off.
    this.applyResults(new Map(), now);
    return null;
  }

  private canFetch(now: number): boolean {
    return (
      this.feed !== null && now >= this.retryAt && (this.remaining === null || this.remaining > 0)
    );
  }

  /** Some open bet has a pick on a game that should have finished. */
  private dueForResults(now: number): boolean {
    for (const bet of this.open.values())
      for (const p of bet.picks) if (p.start + SPORTS_TIMING.resultAfterMs <= now) return true;
    return false;
  }

  private run(now: number, job: () => Promise<void>): Promise<void> {
    const running = job()
      .catch((error: unknown) => {
        console.warn('Sportsbook feed failed:', error instanceof Error ? error.message : error);
        this.retryAt = now + SPORTS_TIMING.retryMs;
      })
      .finally(() => {
        this.busy = null;
      });
    this.busy = running;
    return running;
  }

  private async fetchOdds(now: number): Promise<void> {
    const { games, remaining } = await this.feed!.odds();
    this.games = games;
    this.remaining = remaining ?? this.remaining;
    this.updatedAt = now;
    this.store.putCache(ODDS_KEY, JSON.stringify({ games, remaining: this.remaining }), now);
    this.onBoard();
  }

  private async fetchScores(now: number): Promise<void> {
    const { results, remaining } = await this.feed!.scores();
    this.remaining = remaining ?? this.remaining;
    this.scoresAt = now;
    this.store.putCache(SCORES_KEY, '', now);
    this.applyResults(new Map(results.map((r) => [r.id, r.result])), now);
  }

  /** Settle every open bet these results (and long-gone games) decide. */
  private applyResults(results: Map<string, GameResult>, now: number): void {
    const settled = new Set<string>();
    for (const bet of [...this.open.values()]) {
      const known = new Map(results);
      for (const p of bet.picks)
        if (!known.has(p.gameId) && p.start + SPORTS_TIMING.voidAfterMs <= now)
          known.set(p.gameId, null);
      const outcome = settleBet(bet, known);
      if (!outcome) continue;
      this.store.settleSportsBet(bet.id, outcome.status, outcome.payout, now);
      this.open.delete(bet.id);
      settled.add(bet.accountId);
    }
    if (settled.size) this.onSettled(settled);
  }
}

export function toBet(row: SportsBetRow): SportsBet {
  return {
    id: row.id,
    placedAt: row.placedAt,
    stake: row.stake,
    picks: row.picks,
    status: row.status,
    payout: row.payout,
  };
}
