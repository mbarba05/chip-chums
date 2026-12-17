/**
 * The sportsbook: bets on real NFL games, at real odds, paid in chips (play money only).
 *
 * The server fetches the games and their moneyline prices from a sports odds feed, and
 * later the final scores. A bet is one pick (a straight bet: this team wins) or several
 * picks on different games (a parlay: every one of them has to win, and the prices
 * multiply). The price is locked in when the bet is placed.
 *
 * Prices are American odds, the way a real book shows them: −150 means bet 150 to win 100
 * (the favourite), +130 means bet 100 to win 130 (the underdog). Each side's chance, with
 * the book's cut taken out, is shown beside it as a percentage.
 */

export const SPORTS_LIMITS = {
  minBet: 10,
  maxBet: 5_000,
  /** Picks in one parlay. */
  maxLegs: 6,
  /** The most one bet can pay back (stake included). */
  maxPayout: 250_000,
  /** Open bets one player can have at once. */
  maxOpen: 20,
} as const;

/** Prices outside this range are left off the board (a feed glitch, or a game long decided). */
export const PRICE_RANGE = { min: -5_000, max: 5_000 } as const;

export type SportsSide = 'home' | 'away';

/** A game on the board, with the moneyline price on each team. */
export interface SportsGame {
  id: string;
  home: string;
  away: string;
  /** Kick-off (ms since the epoch). Bets close at kick-off. */
  start: number;
  homePrice: number;
  awayPrice: number;
  /** The sportsbook the prices were taken from. */
  book: string;
}

/** One pick in a bet, with the price locked in when it was placed. */
export interface SportsPick {
  gameId: string;
  side: SportsSide;
  /** The team picked to win, and who they're playing. */
  team: string;
  against: string;
  price: number;
  start: number;
}

export type SportsBetStatus = 'open' | 'won' | 'lost' | 'push' | 'void';

export interface SportsBet {
  id: string;
  placedAt: number;
  stake: number;
  picks: SportsPick[];
  status: SportsBetStatus;
  /** What came back (stake included): 0 when lost, the stake on a push or void. */
  payout: number;
}

/** What the sportsbook screen shows. */
export interface SportsBoard {
  /** False when there's no odds feed (offline play, or no key on the server). */
  open: boolean;
  /** When the prices were last fetched (null if never). */
  updatedAt: number | null;
  /** Games still to kick off, soonest first. */
  games: SportsGame[];
  /** Your bets, newest first: open ones and recently settled. */
  bets: SportsBet[];
}

/** A finished game: the final score, or null if it was called off. */
export type GameResult = { home: number; away: number } | null;

/** American odds to decimal (what 1 chip pays back, stake included). */
export function decimalOdds(price: number): number {
  return price > 0 ? 1 + price / 100 : 1 + 100 / -price;
}

/** Decimal odds back to American, rounded the way books show them. */
export function americanOdds(decimal: number): number {
  return decimal >= 2 ? Math.round((decimal - 1) * 100) : -Math.round(100 / (decimal - 1));
}

/** "+130", "−150", "EVEN". */
export function formatPrice(price: number): string {
  if (price === 100) return 'EVEN';
  return price > 0 ? `+${price}` : `−${-price}`;
}

/** Each side's chance of winning, with the book's cut taken out (they add up to 1). */
export function fairChances(game: Pick<SportsGame, 'homePrice' | 'awayPrice'>): {
  home: number;
  away: number;
} {
  const h = 1 / decimalOdds(game.homePrice);
  const a = 1 / decimalOdds(game.awayPrice);
  return { home: h / (h + a), away: a / (h + a) };
}

/** A sane moneyline price (a whole number, at least ±100, within the range). */
export function validPrice(price: number): boolean {
  return (
    Number.isInteger(price) &&
    Math.abs(price) >= 100 &&
    price >= PRICE_RANGE.min &&
    price <= PRICE_RANGE.max
  );
}

/** What a bet pays back if every pick wins (stake included, capped). */
export function potentialPayout(stake: number, prices: readonly number[]): number {
  const multiplier = prices.reduce((m, p) => m * decimalOdds(p), 1);
  return Math.min(SPORTS_LIMITS.maxPayout, Math.floor(stake * multiplier + 1e-9));
}

/** A picked side of a game, as a pick with its price locked in. */
export function pickOf(game: SportsGame, side: SportsSide): SportsPick {
  return {
    gameId: game.id,
    side,
    team: side === 'home' ? game.home : game.away,
    against: side === 'home' ? game.away : game.home,
    price: side === 'home' ? game.homePrice : game.awayPrice,
    start: game.start,
  };
}

/**
 * Check a bet slip against the board: an error message, or the picks (prices locked in).
 */
export function checkSlip(
  slip: ReadonlyArray<{ gameId: string; side: SportsSide }>,
  stake: number,
  games: readonly SportsGame[],
  now: number,
): { error: string } | { picks: SportsPick[] } {
  if (slip.length === 0) return { error: 'Pick a team first' };
  if (slip.length > SPORTS_LIMITS.maxLegs)
    return { error: `A parlay can have at most ${SPORTS_LIMITS.maxLegs} picks` };
  if (!Number.isInteger(stake) || stake < SPORTS_LIMITS.minBet || stake > SPORTS_LIMITS.maxBet)
    return {
      error: `Bets are ${SPORTS_LIMITS.minBet}–${SPORTS_LIMITS.maxBet.toLocaleString('en-US')} chips`,
    };
  const seen = new Set<string>();
  const picks: SportsPick[] = [];
  for (const s of slip) {
    if (seen.has(s.gameId)) return { error: 'One pick per game in a parlay' };
    seen.add(s.gameId);
    const game = games.find((g) => g.id === s.gameId);
    if (!game) return { error: 'That game isn’t on the board any more' };
    if (game.start <= now) return { error: `${game.away} @ ${game.home} has already kicked off` };
    picks.push(pickOf(game, s.side));
  }
  return { picks };
}

/**
 * Settle a bet from the games' results (by game id; a game not in the map hasn't finished).
 *
 * Any losing pick loses the bet, straight away. A tie or a called-off game is a push for
 * that pick: it drops out of a parlay (counting as evens), and a bet with nothing left in
 * it gives the stake back. Returns null while it still waits on a game.
 */
export function settleBet(
  bet: Pick<SportsBet, 'stake' | 'picks'>,
  results: ReadonlyMap<string, GameResult>,
): { status: Exclude<SportsBetStatus, 'open'>; payout: number } | null {
  let waiting = false;
  let multiplier = 1;
  let wins = 0;
  let called = 0;
  for (const pick of bet.picks) {
    if (!results.has(pick.gameId)) {
      waiting = true;
      continue;
    }
    const result = results.get(pick.gameId) ?? null;
    if (result === null) {
      called++;
      continue;
    }
    const mine = pick.side === 'home' ? result.home : result.away;
    const theirs = pick.side === 'home' ? result.away : result.home;
    if (mine < theirs) return { status: 'lost', payout: 0 };
    if (mine > theirs) {
      wins++;
      multiplier *= decimalOdds(pick.price);
    }
  }
  if (waiting) return null;
  if (wins === 0)
    return { status: called === bet.picks.length ? 'void' : 'push', payout: bet.stake };
  return {
    status: 'won',
    payout: Math.min(SPORTS_LIMITS.maxPayout, Math.floor(bet.stake * multiplier + 1e-9)),
  };
}

/** "49ers to beat the Chargers" / "4-pick parlay". */
export function describeBet(bet: Pick<SportsBet, 'picks'>): string {
  if (bet.picks.length === 1) {
    const p = bet.picks[0]!;
    return `${p.team} over ${p.against}`;
  }
  return `${bet.picks.length}-pick parlay`;
}
