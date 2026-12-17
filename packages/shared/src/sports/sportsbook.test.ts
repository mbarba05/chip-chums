import { describe, expect, it } from 'vitest';
import {
  SPORTS_LIMITS,
  americanOdds,
  checkSlip,
  decimalOdds,
  describeBet,
  fairChances,
  formatPrice,
  pickOf,
  potentialPayout,
  settleBet,
  type GameResult,
  type SportsGame,
} from './sportsbook';

const NOW = Date.parse('2026-12-17T12:00:00Z');
const game = (
  id: string,
  homePrice: number,
  awayPrice: number,
  start = NOW + 3_600_000,
): SportsGame => ({
  id,
  home: `Home ${id}`,
  away: `Away ${id}`,
  start,
  homePrice,
  awayPrice,
  book: 'DraftKings',
});
const GAMES = [game('a', -150, 130), game('b', 120, -140), game('c', -110, -110)];
const bet = (stake: number, ...picks: Array<[string, 'home' | 'away']>) => ({
  stake,
  picks: picks.map(([id, side]) =>
    pickOf(
      GAMES.find((g) => g.id === id)!,
      side,
    ),
  ),
});
const results = (entries: Array<[string, GameResult]>) => new Map(entries);

describe('sportsbook odds', () => {
  it('reads American odds the way a book pays them', () => {
    expect(decimalOdds(-150)).toBeCloseTo(1 + 100 / 150); // bet 150 to win 100
    expect(decimalOdds(130)).toBeCloseTo(2.3); // bet 100 to win 130
    expect(decimalOdds(100)).toBe(2);
    for (const p of [-640, -150, -110, 100, 130, 471]) expect(americanOdds(decimalOdds(p))).toBe(p);
    expect(formatPrice(130)).toBe('+130');
    expect(formatPrice(-150)).toBe('−150');
    expect(formatPrice(100)).toBe('EVEN');
  });

  it('shows each side’s chance with the book’s cut taken out', () => {
    // A 60/40 game, as a book prices it: about −150 and +130.
    const c = fairChances({ homePrice: -150, awayPrice: 130 });
    expect(c.home + c.away).toBeCloseTo(1);
    expect(c.home).toBeCloseTo(0.58, 2);
    expect(fairChances({ homePrice: -110, awayPrice: -110 }).home).toBeCloseTo(0.5);
  });

  it('pays a parlay at its prices multiplied, rounded down and capped', () => {
    expect(potentialPayout(100, [130])).toBe(230);
    expect(potentialPayout(100, [-150])).toBe(166);
    expect(potentialPayout(100, [130, 120])).toBe(506); // 2.3 × 2.2
    expect(potentialPayout(5000, [500, 500, 500, 500])).toBe(SPORTS_LIMITS.maxPayout);
  });
});

describe('the bet slip', () => {
  it('locks in the board’s prices for the teams picked', () => {
    const slip = checkSlip(
      [
        { gameId: 'a', side: 'away' },
        { gameId: 'b', side: 'home' },
      ],
      100,
      GAMES,
      NOW,
    );
    expect(slip).toEqual({
      picks: [
        expect.objectContaining({ gameId: 'a', team: 'Away a', against: 'Home a', price: 130 }),
        expect.objectContaining({ gameId: 'b', team: 'Home b', price: 120 }),
      ],
    });
  });

  it('refuses a game that’s kicked off, one not on the board, two picks on one game, and odd stakes', () => {
    const started = [...GAMES, game('d', -120, 100, NOW - 1)];
    const err = (slip: Array<{ gameId: string; side: 'home' | 'away' }>, stake = 100) =>
      'error' in checkSlip(slip, stake, started, NOW);
    expect(err([{ gameId: 'd', side: 'home' }])).toBe(true);
    expect(err([{ gameId: 'zzz', side: 'home' }])).toBe(true);
    expect(
      err([
        { gameId: 'a', side: 'home' },
        { gameId: 'a', side: 'away' },
      ]),
    ).toBe(true);
    expect(err([])).toBe(true);
    expect(err([{ gameId: 'a', side: 'home' }], SPORTS_LIMITS.minBet - 1)).toBe(true);
    expect(err([{ gameId: 'a', side: 'home' }], SPORTS_LIMITS.maxBet + 1)).toBe(true);
    expect(err([{ gameId: 'a', side: 'home' }], 10.5)).toBe(true);
    expect(err([{ gameId: 'a', side: 'home' }])).toBe(false);
  });
});

describe('settling bets', () => {
  it('pays a straight bet that wins at its price, and nothing when it loses', () => {
    const b = bet(100, ['a', 'away']); // +130
    expect(settleBet(b, results([['a', { home: 17, away: 24 }]]))).toEqual({
      status: 'won',
      payout: 230,
    });
    expect(settleBet(b, results([['a', { home: 24, away: 17 }]]))).toEqual({
      status: 'lost',
      payout: 0,
    });
  });

  it('waits for every game of a parlay, but a losing pick loses it at once', () => {
    const b = bet(100, ['a', 'away'], ['b', 'home']);
    expect(settleBet(b, results([['a', { home: 17, away: 24 }]]))).toBeNull();
    expect(settleBet(b, results([['b', { home: 3, away: 10 }]]))).toEqual({
      status: 'lost',
      payout: 0,
    });
    expect(
      settleBet(
        b,
        results([
          ['a', { home: 17, away: 24 }],
          ['b', { home: 30, away: 10 }],
        ]),
      ),
    ).toEqual({ status: 'won', payout: 506 });
  });

  it('drops a tied or called-off game out of a parlay; a bet with nothing left gives the stake back', () => {
    const b = bet(100, ['a', 'away'], ['c', 'home']);
    // The tie drops out: the rest pays as a straight bet.
    expect(
      settleBet(
        b,
        results([
          ['a', { home: 17, away: 24 }],
          ['c', { home: 20, away: 20 }],
        ]),
      ),
    ).toEqual({ status: 'won', payout: 230 });
    expect(settleBet(bet(100, ['c', 'home']), results([['c', { home: 20, away: 20 }]]))).toEqual({
      status: 'push',
      payout: 100,
    });
    expect(
      settleBet(
        bet(100, ['a', 'home'], ['c', 'home']),
        results([
          ['a', null],
          ['c', null],
        ]),
      ),
    ).toEqual({
      status: 'void',
      payout: 100,
    });
  });

  it('says what a bet was', () => {
    expect(describeBet(bet(100, ['a', 'away']))).toBe('Away a over Home a');
    expect(describeBet(bet(100, ['a', 'away'], ['b', 'home'], ['c', 'home']))).toBe(
      '3-pick parlay',
    );
  });
});
