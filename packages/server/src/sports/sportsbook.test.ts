import { CASINO_FLOOR, type GameResult, type SportsGame } from '@chip-chums/shared';
import { describe, expect, it } from 'vitest';
import { MemoryAccountStore } from '../accounts/memoryStore';
import { GameServer } from '../gameServer';
import { FakeClient } from '../testUtils';
import { oddsApiFeed, parseOdds, parseScores, type OddsFeed } from './oddsApi';
import { SPORTS_TIMING } from './sportsbook';

const HOUR = 3_600_000;
const START = Date.parse('2026-12-17T12:00:00Z');

/** A feed that serves whatever the test sets, and counts what it was asked for. */
class FakeFeed implements OddsFeed {
  games: SportsGame[] = [];
  results: Array<{ id: string; result: GameResult }> = [];
  remaining = 400;
  calls = { odds: 0, scores: 0 };
  fail = false;
  odds() {
    this.calls.odds++;
    if (this.fail) return Promise.reject(new Error('down'));
    return Promise.resolve({ games: structuredClone(this.games), remaining: --this.remaining });
  }
  scores() {
    this.calls.scores++;
    if (this.fail) return Promise.reject(new Error('down'));
    this.remaining -= 2;
    return Promise.resolve({ results: structuredClone(this.results), remaining: this.remaining });
  }
}

const niners: SportsGame = {
  id: 'g1',
  home: 'Los Angeles Chargers',
  away: 'San Francisco 49ers',
  start: START + 8 * HOUR,
  homePrice: 471,
  awayPrice: -640,
  book: 'DraftKings',
};
const lions: SportsGame = {
  id: 'g2',
  home: 'Detroit Lions',
  away: 'Green Bay Packers',
  start: START + 30 * HOUR,
  homePrice: -150,
  awayPrice: 130,
  book: 'DraftKings',
};

const settle = () => new Promise((r) => setTimeout(r, 0));
async function ticks(server: GameServer, n: number) {
  for (let i = 0; i < n; i++) {
    server.tick();
    await settle();
  }
}

function setup(store = new MemoryAccountStore(), feed: FakeFeed | null = new FakeFeed()) {
  const clock = { t: START };
  if (feed) feed.games = [niners, lions];
  const server = new GameServer({ now: () => clock.t, store, sportsFeed: feed });
  return { server, feed: feed!, clock, store };
}

const counter = CASINO_FLOOR.stations.find((s) => s.kind === 'sportsbook')!;

function atCounter(server: GameServer, name = 'Ann', token?: string): FakeClient {
  const c = new FakeClient(server).hello(name, token);
  c.send({ type: 'joinPublic' });
  Object.assign(c.session, { x: counter.x, z: counter.z, level: counter.level });
  return c;
}

describe('the sportsbook', () => {
  it('stands upstairs on the Games Floor, on open floor', () => {
    expect(counter.level).toBe(1);
    expect(counter.interactRadius).toBeGreaterThan(2);
  });

  it('fetches the odds and shows the board, without fetching again for hours', async () => {
    const { server, feed, clock } = setup();
    server.tick();
    await settle();
    const a = atCounter(server);
    a.send({ type: 'sportsBoard' });
    const board = a.last('sportsBoard')!.board;
    expect(board.open).toBe(true);
    expect(board.games.map((g) => g.id)).toEqual(['g1', 'g2']);
    for (let i = 0; i < 50; i++) server.tick();
    clock.t += SPORTS_TIMING.oddsEveryMs - 1;
    server.tick();
    await settle();
    expect(feed.calls.odds).toBe(1);
    clock.t += 1;
    server.tick();
    await settle();
    expect(feed.calls.odds).toBe(2);
    // Whoever looked at the board gets the new odds.
    expect(a.received('sportsBoard').length).toBe(2);
  });

  it('keeps the odds it fetched: a restarted server doesn’t fetch them again', async () => {
    const store = new MemoryAccountStore();
    const first = setup(store);
    first.server.tick();
    await settle();
    const again = setup(store);
    again.server.tick();
    await settle();
    expect(again.feed.calls.odds).toBe(0);
    const a = atCounter(again.server);
    a.send({ type: 'sportsBoard' });
    expect(a.last('sportsBoard')!.board.games).toHaveLength(2);
  });

  it('is closed with no feed', () => {
    const server = new GameServer({ now: () => START });
    const a = atCounter(server);
    a.send({ type: 'sportsBoard' });
    expect(a.last('sportsBoard')!.board).toMatchObject({ open: false, games: [] });
    a.send({ type: 'sportsBet', picks: [{ gameId: 'g1', side: 'away' }], stake: 100 });
    expect(a.last('error')?.message).toMatch(/closed/);
  });

  it('takes a straight bet: the stake comes off, the price is locked in', async () => {
    const { server } = setup();
    server.tick();
    await settle();
    const a = atCounter(server);
    const chips = a.session.account.chips;
    a.send({ type: 'sportsBet', picks: [{ gameId: 'g2', side: 'away' }], stake: 100 });
    expect(a.session.account.chips).toBe(chips - 100);
    expect(a.last('sportsBoard')!.board.bets).toEqual([
      expect.objectContaining({
        stake: 100,
        status: 'open',
        picks: [expect.objectContaining({ team: 'Green Bay Packers', price: 130 })],
      }),
    ]);
  });

  it('refuses bets away from the counter, after kick-off, or with chips you don’t have', async () => {
    const { server, clock } = setup();
    server.tick();
    await settle();
    const a = atCounter(server);
    const chips = a.session.account.chips;
    Object.assign(a.session, { x: 0, z: 0, level: 0 });
    a.send({ type: 'sportsBet', picks: [{ gameId: 'g1', side: 'away' }], stake: 100 });
    expect(a.last('error')?.message).toMatch(/counter/);
    Object.assign(a.session, { x: counter.x, z: counter.z, level: 1 });
    a.send({
      type: 'sportsBet',
      picks: [{ gameId: 'g1', side: 'away' }],
      stake: chips + 1 > 5000 ? 5000 : chips + 1,
    });
    if (chips < 5000) expect(a.last('error')?.message).toMatch(/chips/);
    clock.t = niners.start;
    a.send({ type: 'sportsBet', picks: [{ gameId: 'g1', side: 'away' }], stake: 100 });
    expect(a.last('error')?.message).toMatch(/kicked off/);
    expect(a.session.account.chips).toBe(chips);
  });

  it('settles bets from the final scores and pays a winner who’s online, with a message', async () => {
    const { server, feed, clock } = setup();
    server.tick();
    await settle();
    const a = atCounter(server);
    const chips = a.session.account.chips;
    a.send({ type: 'sportsBet', picks: [{ gameId: 'g2', side: 'away' }], stake: 100 });
    // Before the game is over, no scores are fetched.
    clock.t = lions.start + HOUR;
    server.tick();
    await settle();
    expect(feed.calls.scores).toBe(0);
    clock.t = lions.start + SPORTS_TIMING.resultAfterMs;
    feed.results = [{ id: 'g2', result: { home: 20, away: 27 } }];
    server.tick();
    await settle();
    expect(feed.calls.scores).toBe(1);
    expect(a.last('sportsResults')!.results).toEqual([
      expect.objectContaining({ status: 'won', payout: 230 }),
    ]);
    expect(a.session.account.chips).toBe(chips - 100 + 230);
    // Paid once only.
    server.tick();
    await settle();
    expect(a.received('sportsResults')).toHaveLength(1);
  });

  it('pays a parlay to a player who was offline when it settled, the next time they log in', async () => {
    const { server, feed, clock } = setup();
    server.tick();
    await settle();
    const a = atCounter(server);
    const token = a.last('welcome')!.token;
    a.send({
      type: 'sportsBet',
      picks: [
        { gameId: 'g1', side: 'away' },
        { gameId: 'g2', side: 'away' },
      ],
      stake: 200,
    });
    const after = a.session.account.chips;
    a.disconnect();
    server.saveAccounts();
    clock.t = lions.start + SPORTS_TIMING.resultAfterMs;
    feed.results = [
      { id: 'g1', result: { home: 10, away: 31 } },
      { id: 'g2', result: { home: 20, away: 27 } },
    ];
    await server.settleSports(); // the sleeping server's alarm
    const back = atCounter(server, 'Ann', token);
    const won = Math.floor(200 * (1 + 100 / 640) * 2.3);
    expect(back.last('sportsResults')!.results).toEqual([
      expect.objectContaining({ status: 'won', payout: won }),
    ]);
    // (A day on, so the daily bonus came too.)
    expect(back.session.account.chips).toBe(after + won + back.last('welcome')!.dailyBonus);
    // And only once.
    back.disconnect();
    const third = atCounter(server, 'Ann', token);
    expect(third.received('sportsResults')).toHaveLength(0);
  });

  it('tells a loser too, and gives the stake back on a game that was called off', async () => {
    const { server, feed, clock } = setup();
    server.tick();
    await settle();
    const a = atCounter(server);
    const chips = a.session.account.chips;
    a.send({ type: 'sportsBet', picks: [{ gameId: 'g1', side: 'home' }], stake: 50 });
    a.send({ type: 'sportsBet', picks: [{ gameId: 'g2', side: 'home' }], stake: 70 });
    clock.t = lions.start + SPORTS_TIMING.resultAfterMs;
    feed.results = [{ id: 'g1', result: { home: 10, away: 31 } }];
    await ticks(server, 2); // stale odds first, then the scores
    expect(a.last('sportsResults')!.results).toEqual([
      expect.objectContaining({ status: 'lost', payout: 0 }),
    ]);
    // The Lions game never finishes: a week on, it's void and the stake comes back.
    clock.t = lions.start + SPORTS_TIMING.voidAfterMs;
    feed.results = [];
    await ticks(server, 3);
    expect(a.last('sportsResults')!.results).toEqual([
      expect.objectContaining({ status: 'void', payout: 70 }),
    ]);
    expect(a.session.account.chips).toBe(chips - 50);
  });

  it('looks for scores at most every half hour, and backs off when the feed is down', async () => {
    const { server, feed, clock } = setup();
    server.tick();
    await settle();
    const a = atCounter(server);
    a.send({ type: 'sportsBet', picks: [{ gameId: 'g1', side: 'away' }], stake: 100 });
    clock.t = niners.start + SPORTS_TIMING.resultAfterMs;
    for (let i = 0; i < 20; i++) {
      server.tick();
      await settle();
      clock.t += 60_000;
    }
    expect(feed.calls.scores).toBe(1);
    feed.fail = true;
    clock.t += SPORTS_TIMING.scoresEveryMs;
    server.tick();
    await settle();
    expect(feed.calls.scores).toBe(2);
    clock.t += SPORTS_TIMING.retryMs - 1;
    server.tick();
    await settle();
    expect(feed.calls.scores).toBe(2);
  });

  it('stops fetching when the feed’s allowance is used up', async () => {
    const { server, feed, clock } = setup();
    feed.remaining = 1;
    server.tick();
    await settle();
    expect(feed.calls.odds).toBe(1);
    clock.t += SPORTS_TIMING.oddsEveryLowMs * 2;
    server.tick();
    await settle();
    expect(feed.calls.odds).toBe(1);
  });
});

describe('The Odds API', () => {
  const sample = [
    {
      id: 'g1',
      commence_time: '2026-12-18T01:15:00Z',
      home_team: 'Los Angeles Chargers',
      away_team: 'San Francisco 49ers',
      bookmakers: [
        {
          key: 'betus',
          title: 'BetUS',
          markets: [
            {
              key: 'h2h',
              outcomes: [
                { name: 'Los Angeles Chargers', price: 500 },
                { name: 'San Francisco 49ers', price: -700 },
              ],
            },
          ],
        },
        {
          key: 'draftkings',
          title: 'DraftKings',
          markets: [
            {
              key: 'h2h',
              outcomes: [
                { name: 'Los Angeles Chargers', price: 471 },
                { name: 'San Francisco 49ers', price: -640 },
              ],
            },
          ],
        },
      ],
    },
    { id: 'broken', home_team: 'X', away_team: 'Y', commence_time: 'soon', bookmakers: [] },
    {
      id: 'no-prices',
      commence_time: '2026-12-18T01:15:00Z',
      home_team: 'A',
      away_team: 'B',
      bookmakers: [
        {
          key: 'draftkings',
          markets: [
            {
              key: 'h2h',
              outcomes: [
                { name: 'A', price: 99999 },
                { name: 'B', price: -99999 },
              ],
            },
          ],
        },
      ],
    },
  ];

  it('reads the games and takes a well-known book’s prices', () => {
    expect(parseOdds(sample)).toEqual([
      {
        id: 'g1',
        home: 'Los Angeles Chargers',
        away: 'San Francisco 49ers',
        start: Date.parse('2026-12-18T01:15:00Z'),
        homePrice: 471,
        awayPrice: -640,
        book: 'DraftKings',
      },
    ]);
    expect(parseOdds({ message: 'nope' })).toEqual([]);
  });

  it('reads only finished games’ scores', () => {
    expect(
      parseScores([
        {
          id: 'done',
          completed: true,
          home_team: 'Jacksonville Jaguars',
          away_team: 'Pittsburgh Steelers',
          scores: [
            { name: 'Jacksonville Jaguars', score: '27' },
            { name: 'Pittsburgh Steelers', score: '9' },
          ],
        },
        { id: 'later', completed: false, home_team: 'A', away_team: 'B', scores: null },
      ]),
    ).toEqual([{ id: 'done', result: { home: 27, away: 9 } }]);
  });

  it('asks for the NFL moneyline, and never puts the key in an error', async () => {
    const urls: string[] = [];
    const feed = oddsApiFeed('secret-key', (url) => {
      urls.push(url);
      return Promise.resolve({
        ok: urls.length === 1,
        status: urls.length === 1 ? 200 : 401,
        headers: { get: (n: string) => (n === 'x-requests-remaining' ? '497' : null) },
        json: () => Promise.resolve(sample),
      });
    });
    const odds = await feed.odds();
    expect(odds.remaining).toBe(497);
    expect(odds.games).toHaveLength(1);
    expect(urls[0]).toMatch(/americanfootball_nfl\/odds\?apiKey=secret-key&regions=us&markets=h2h/);
    const error = await feed.scores().catch((e: Error) => e);
    expect(String(error)).toMatch(/401/);
    expect(String(error)).not.toMatch(/secret-key/);
  });
});
