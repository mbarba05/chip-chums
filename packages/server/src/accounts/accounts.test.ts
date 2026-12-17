import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { CASINO_FLOOR, ECONOMY, PROTOCOL_VERSION, type HoldemHandView } from '@chip-chums/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { GameServer } from '../gameServer';
import { FakeClient } from '../testUtils';
import { hashToken } from './service';
import { PlayerAccount } from './account';
import { MIGRATIONS } from './sqlStore';
import { SqliteAccountStore } from './sqliteStore';

const DAY = 86_400_000;
let time: number;
let dir: string;
let dbPath: string;

beforeEach(() => {
  time = Date.UTC(2026, 11, 11, 12, 0, 0);
  dir = mkdtempSync(join(tmpdir(), 'chip-chums-test-'));
  dbPath = join(dir, 'test.db');
});
/** Every store a test opens, so it can be closed (Windows won't delete an open file). */
const opened: SqliteAccountStore[] = [];
afterEach(() => {
  for (const store of opened.splice(0)) {
    try {
      store.close();
    } catch {
      // already closed by server.shutdown()
    }
  }
  rmSync(dir, { recursive: true, force: true });
});

function openStore(path = dbPath): SqliteAccountStore {
  const store = new SqliteAccountStore(path);
  opened.push(store);
  return store;
}

const newServer = (store = openStore()) => new GameServer({ now: () => time, store });

function join_(server: GameServer, name = 'Ann', token?: string): FakeClient {
  const c = new FakeClient(server).hello(name, token);
  c.send({ type: 'joinPublic' });
  return c;
}

const tokenOf = (c: FakeClient) => c.last('welcome')!.token;
const cashier = CASINO_FLOOR.stations.find((s) => s.kind === 'cashier')!;

function atCashier(c: FakeClient): void {
  c.session.x = cashier.x;
  c.session.z = cashier.z + cashier.interactRadius - 0.6;
}

function sit(c: FakeClient, tableId: string): void {
  const t = CASINO_FLOOR.tables.find((x) => x.id === tableId)!;
  c.session.x = t.x;
  c.session.z = t.z + t.interactRadius - 0.5;
  c.send({ type: 'sit', tableId });
}

describe('SqliteAccountStore', () => {
  it('upgrades a v1 database to v2 without losing accounts, then takes device tokens', () => {
    // A database from before transfer codes: only the first migration has run.
    const raw = new DatabaseSync(dbPath);
    raw.exec(MIGRATIONS[0]!);
    raw.exec('PRAGMA user_version = 1');
    raw
      .prepare(
        `INSERT INTO accounts (id, token_hash, name, avatar, chips, cash, stats, last_daily_day, created_at, last_seen_at)
         VALUES ('old', 'hash-old', 'Old Timer', NULL, 777, 50, ?, 0, 1, 1)`,
      )
      .run(
        JSON.stringify({
          roundsPlayed: 0,
          roundsByGame: { holdem: 0, blackjack: 0, roulette: 0, slots: 0 },
          biggestWin: 0,
          netWinnings: 0,
        }),
      );
    raw.close();

    const store = openStore();
    expect(store.schemaVersion).toBe(MIGRATIONS.length);
    expect(store.findByTokenHash('hash-old')).toMatchObject({ id: 'old', chips: 777 });
    store.addToken('old', 'hash-phone', 2);
    expect(store.findByTokenHash('hash-phone')).toMatchObject({ id: 'old', chips: 777 });
    expect(store.findByTokenHash('hash-old')).toMatchObject({ id: 'old' }); // first device still works
    expect(store.findByTokenHash('nope')).toBeUndefined();
  });

  it('creates the schema once and keeps data when reopened', () => {
    const store = openStore();
    expect(store.schemaVersion).toBe(MIGRATIONS.length);
    store.create(
      {
        id: 'a1',
        name: 'Ann',
        avatar: null,
        chips: 5,
        cash: 6,
        stats: {
          roundsPlayed: 0,
          roundsByGame: {
            holdem: 0,
            blackjack: 0,
            roulette: 0,
            slots: 0,
            craps: 0,
            wheel: 0,
            horses: 0,
            plinko: 0,
          },
          biggestWin: 0,
          netWinnings: 0,
        },
        lastDailyDay: 0,
      },
      hashToken('secret-token-123456'),
      time,
    );
    store.close();
    const again = openStore();
    expect(again.schemaVersion).toBe(MIGRATIONS.length);
    expect(again.findByTokenHash(hashToken('secret-token-123456'))).toMatchObject({
      id: 'a1',
      chips: 5,
      cash: 6,
    });
    again.close();
  });

  it('never stores the token itself, only its hash', () => {
    const server = newServer();
    const token = tokenOf(join_(server));
    server.shutdown();
    const bytes = readFileSync(dbPath).toString('latin1');
    expect(bytes).not.toContain(token);
    expect(bytes).toContain(hashToken(token));
  });

  it('refuses a negative balance at the database level', () => {
    const store = openStore(':memory:');
    const row = {
      id: 'x',
      name: 'X',
      avatar: null,
      chips: -1,
      cash: 0,
      stats: {} as never,
      lastDailyDay: 0,
    };
    expect(() => store.create(row, 'h', time)).toThrow(/CHECK/);
  });
});

describe('accounts', () => {
  it('gives a new player starting chips, cash and a token', () => {
    const c = join_(newServer());
    expect(c.last('welcome')).toMatchObject({
      chips: ECONOMY.startingChips,
      cash: ECONOMY.startingCash,
      isNew: true,
      dailyBonus: 0,
    });
    expect(tokenOf(c).length).toBeGreaterThanOrEqual(40);
  });

  it('keeps balances, stats and the look across a server restart', () => {
    const server = newServer();
    const a = join_(server);
    const token = tokenOf(a);
    sit(a, 'slots-1');
    a.send({
      type: 'tableAction',
      tableId: 'slots-1',
      action: { game: 'slots', action: { type: 'spin', bet: 10 } },
    });
    const chips = a.session.chips;
    server.shutdown();

    const restarted = newServer();
    const back = join_(restarted, 'Ann the Second', token);
    expect(back.last('welcome')).toMatchObject({ chips, cash: ECONOMY.startingCash, isNew: false });
    expect(back.session.account.stats.roundsByGame.slots).toBe(1);
    // The character was made once: a different name or look from the menu doesn't change it.
    expect(back.session.account.name).toBe('Ann');
    expect(back.last('welcome')).toMatchObject({ name: 'Ann', avatar: a.session.avatar });
    expect(back.session.name).toBe('Ann');
  });

  it('gives an account saved before looks were kept the look it signs in with', () => {
    const server = newServer();
    const a = join_(server);
    const token = tokenOf(a);
    a.session.account.avatar = null;
    a.session.account.markDirty();
    server.shutdown();
    const back = new FakeClient(newServer());
    back.send({
      type: 'hello',
      protocol: PROTOCOL_VERSION,
      name: 'Ann',
      avatar: { species: 'fox', fur: '#ff9f3a', outfit: '#3cc6c0' },
      token,
    });
    expect(back.last('welcome')!.avatar.species).toBe('fox');
  });

  it('gives the account a character the player just remade in the creator', () => {
    const server = newServer();
    const a = join_(server);
    const token = tokenOf(a);
    server.shutdown();
    const bear = { species: 'bear', fur: '#8a5a3c', outfit: '#3cc6c0' } as const;
    // Without the flag the account's own look still wins...
    const stale = new FakeClient(newServer());
    stale.send({ type: 'hello', protocol: PROTOCOL_VERSION, name: 'Bo', avatar: bear, token });
    expect(stale.last('welcome')).toMatchObject({ name: 'Ann' });
    expect(stale.last('welcome')!.avatar.species).not.toBe('bear');
    // ...but a freshly made character replaces it, and sticks.
    const remade = new FakeClient(newServer());
    remade.send({
      type: 'hello',
      protocol: PROTOCOL_VERSION,
      name: 'Bo',
      avatar: bear,
      token,
      remade: true,
    });
    expect(remade.last('welcome')).toMatchObject({ name: 'Bo', avatar: bear });
    remade.session.account.markDirty();
  });

  it('starts a fresh account for an unknown token', () => {
    const c = join_(newServer(), 'Ann', 'not-a-real-token-at-all');
    expect(c.last('welcome')).toMatchObject({ isNew: true });
    expect(tokenOf(c)).not.toBe('not-a-real-token-at-all');
  });

  it('saves changed accounts in batches on the tick', () => {
    const store = openStore();
    const server = newServer(store);
    const a = join_(server);
    a.session.chips = 1234;
    const row = () => store.findById(a.session.account.id!)!;
    expect(row().chips).toBe(ECONOMY.startingChips); // not yet written
    time += 2500;
    server.tick();
    expect(row().chips).toBe(1234);
  });

  it('lets a second sign-in take over and closes the first connection', () => {
    const server = newServer();
    const first = join_(server);
    const second = join_(server, 'Ann', tokenOf(first));
    expect(first.last('error')?.code).toBe('signed_in_elsewhere');
    expect(first.closed?.code).toBe(4009);
    second.session.chips = 999;
    expect(second.last('wallet')).toMatchObject({ chips: 999 });
    expect(first.received('wallet')).toHaveLength(0);
  });
});

describe('daily bonus', () => {
  it('pays once per UTC day, never on the day you sign up', () => {
    const server = newServer();
    const token = tokenOf(join_(server));
    expect(join_(server, 'Ann', token).last('welcome')!.dailyBonus).toBe(0);

    time += DAY;
    const next = join_(server, 'Ann', token);
    expect(next.last('welcome')).toMatchObject({
      dailyBonus: ECONOMY.dailyBonusChips,
      chips: ECONOMY.startingChips + ECONOMY.dailyBonusChips,
    });
    expect(join_(server, 'Ann', token).last('welcome')!.dailyBonus).toBe(0);
    expect(server.accounts.store.ledger(next.session.account.id!).map((l) => l.kind)).toEqual([
      'signup',
      'daily',
    ]);
  });
});

describe('cashier', () => {
  it('trades cash for chips and back at the counter', () => {
    const server = newServer();
    const a = join_(server);
    atCashier(a);
    a.send({ type: 'exchange', direction: 'buyChips', amount: 200 });
    expect(a.last('exchanged')).toEqual({ type: 'exchanged', direction: 'buyChips', amount: 200 });
    expect(a.last('wallet')).toEqual({ type: 'wallet', chips: 1200, cash: 300 });
    a.send({ type: 'exchange', direction: 'cashOut', amount: 700 });
    expect(a.last('wallet')).toEqual({ type: 'wallet', chips: 500, cash: 1000 });
    expect(server.accounts.store.ledger(a.session.account.id!)).toEqual([
      { kind: 'signup', chipsDelta: 1000, cashDelta: 500 },
      { kind: 'buyChips', chipsDelta: 200, cashDelta: -200 },
      { kind: 'cashOut', chipsDelta: -700, cashDelta: 700 },
    ]);
  });

  it('only serves players standing at the counter', () => {
    const a = join_(newServer());
    a.send({ type: 'exchange', direction: 'buyChips', amount: 10 }); // still at the spawn
    expect(a.last('error')?.code).toBe('too_far');
    sit(a, 'slots-1');
    atCashier(a);
    a.send({ type: 'exchange', direction: 'buyChips', amount: 10 });
    expect(a.last('error')?.message).toMatch(/Stand up/);
    expect(a.session.cash).toBe(ECONOMY.startingCash);
  });

  it('refuses more than you have', () => {
    const a = join_(newServer());
    atCashier(a);
    a.send({ type: 'exchange', direction: 'buyChips', amount: ECONOMY.startingCash + 1 });
    expect(a.last('error')?.code).toBe('insufficient_chips');
    a.send({ type: 'exchange', direction: 'cashOut', amount: 5000 });
    expect(a.last('error')?.code).toBe('insufficient_chips');
    expect(a.received('exchanged')).toHaveLength(0);
  });
});

describe('chips in play', () => {
  function startHand(server: GameServer) {
    const a = join_(server, 'Ann');
    const b = join_(server, 'Ben');
    sit(a, 'poker-1');
    sit(b, 'poker-1');
    time += 3500;
    server.tick();
    const state = a.last('tableState')!;
    if (state.game !== 'holdem' || state.state.phase !== 'playing') throw new Error('no hand');
    return { a, b, hand: state.state as HoldemHandView };
  }

  it('are saved with the balance, so a crash mid-hand loses nothing', () => {
    const store = openStore();
    const server = newServer(store);
    const { a } = startHand(server);
    expect(a.session.chips).toBe(0); // the whole stack is on the table
    server.saveAccounts();
    expect(store.findById(a.session.account.id!)!.chips).toBe(1000);
  });

  it('reach a player who reconnects mid-hand', () => {
    const server = newServer();
    const { a, b, hand } = startHand(server);
    const act = (c: FakeClient, type: string) =>
      c.send({
        type: 'tableAction',
        tableId: 'poker-1',
        action: { game: 'holdem', action: { type } },
      });
    // Make sure it's Ben's turn when Ann drops, so the hand is still running.
    if (hand.toAct === a.session.id) act(a, 'call');
    const token = tokenOf(a);
    a.disconnect();
    const back = join_(server, 'Ann', token);
    expect(back.session.account).toBe(a.session.account); // same in-memory account

    // Ben keeps playing; Ann has left the table, so she's folded when her turn comes.
    for (let i = 0; i < 10; i++) {
      const s = b.last('tableState')!;
      if (s.game !== 'holdem' || s.state.phase !== 'playing') break;
      if (s.state.legal) act(b, s.state.legal.canCheck ? 'check' : 'call');
    }
    const result = b.last('tableState')!;
    expect(result.game === 'holdem' && result.state.phase).toBe('result');
    // Her returned stack lands on the reconnected session.
    expect(back.last('wallet')).toMatchObject({ chips: back.session.chips });
    expect(back.session.chips + b.session.chips).toBe(2000);
    expect(back.session.chips).toBeGreaterThan(0);
  });
});

describe('profile and leaderboard', () => {
  it('ranks real players by chips + cash and marks you', () => {
    const server = new GameServer({ now: () => time, npcs: true });
    const rich = join_(server, 'Rich');
    rich.session.chips = 9000;
    const poor = join_(server, 'Poor');
    for (let i = 0; i < 300; i++) {
      time += 1000 / 15;
      server.tick(); // NPCs arrive (and must not show up on the board)
    }
    poor.send({ type: 'getProfile' });
    const profile = poor.last('profile')!;
    expect(profile.leaderboard).toEqual([
      { name: 'Rich', worth: 9500, you: false },
      { name: 'Poor', worth: 1500, you: true },
    ]);
    expect(profile.stats.roundsPlayed).toBe(0);
  });

  it('tracks rounds, biggest win and net winnings', () => {
    const a = join_(newServer());
    sit(a, 'slots-1');
    for (let i = 0; i < 20; i++) {
      time += 1500;
      a.send({
        type: 'tableAction',
        tableId: 'slots-1',
        action: { game: 'slots', action: { type: 'spin', bet: 5 } },
      });
    }
    a.send({ type: 'getProfile' });
    const { stats } = a.last('profile')!;
    expect(stats.roundsPlayed).toBe(20);
    expect(stats.roundsByGame.slots).toBe(20);
    expect(stats.netWinnings).toBe(a.session.chips - 1000);
    expect(stats.biggestWin).toBeGreaterThanOrEqual(0);
  });

  it('counts a round of a new game for a save made before that game existed', () => {
    const old = {
      roundsPlayed: 3,
      roundsByGame: { holdem: 3, blackjack: 0, roulette: 0, slots: 0 },
      biggestWin: 0,
      netWinnings: 0,
    };
    const account = new PlayerAccount('old', 100, 0, 'Old', null, old as never);
    account.recordRound('craps', 10, 20);
    expect(account.stats.roundsByGame.craps).toBe(1);
    expect(account.stats.roundsPlayed).toBe(4);
  });
});
