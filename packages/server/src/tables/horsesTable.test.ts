import { CASINO_FLOOR, horses, replayHorses, type HorsesView } from '@chip-chums/shared';
import { createHash } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { GameServer } from '../gameServer';
import { FakeClient } from '../testUtils';

let time: number;
let server: GameServer;
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
const book = CASINO_FLOOR.tables.find((t) => t.id === 'horses-1')!;

beforeEach(() => {
  // Two seconds into race 100's betting.
  time = 100 * horses.RACE_CYCLE_MS + 2000;
  server = new GameServer({ now: () => time, startingChips: 1000 });
});

function atTheBook(name: string): FakeClient {
  const c = new FakeClient(server).hello(name);
  c.send({ type: 'joinPublic' });
  Object.assign(c.session, { x: book.x, z: book.z + 3, level: 1 });
  c.send({ type: 'sit', tableId: 'horses-1' });
  return c;
}
const view = (c: FakeClient): HorsesView => {
  const m = c
    .received('tableState')
    .filter((x) => x.tableId === 'horses-1')
    .at(-1)!;
  return m.state as HorsesView;
};
const bet = (c: FakeClient, runner: number, amount: number) =>
  c.send({
    type: 'tableAction',
    tableId: 'horses-1',
    action: { game: 'horses', action: { type: 'bet', runner, amount } },
  });
function advance(ms: number): void {
  for (let t = 0; t < ms; t += 500) {
    time += 500;
    server.tick();
  }
}

describe('the race book', () => {
  it('takes bets on the race on now, then runs it at the gates and pays the winner', () => {
    const a = atTheBook('Ann');
    expect(a.session.tableId).toBe('horses-1');
    const v = view(a);
    expect(v).toMatchObject({ race: 100, phase: 'betting', run: null });
    expect(v.field).toEqual(horses.fieldFor(100));
    const committed = v.fairness.commitment;
    // A bet on every horse: exactly one of them wins.
    for (let r = 0; r < 6; r++) bet(a, r, 10);
    expect(a.session.chips).toBe(1000 - 60);

    advance(horses.BETTING_MS);
    const running = view(a);
    expect(running.phase).toBe('running');
    expect(sha256(running.run!.seed)).toBe(committed);
    expect(replayHorses({ seed: running.run!.seed, race: 100, order: running.run!.order }).ok).toBe(
      true,
    );
    // Too late now.
    bet(a, 0, 10);
    expect(a.last('error')?.message).toMatch(/bets are closed/);
    // Not paid till they're all home.
    expect(a.session.chips).toBe(940);

    advance(horses.RACE_OVER_MS);
    const done = view(a);
    const winner = done.run!.order[0]!;
    const paid = Math.floor(10 * done.field[winner]!.pays + 1e-9);
    expect(done.phase).toBe('result');
    expect(done.returned).toEqual({ [a.session.id]: paid });
    expect(a.session.chips).toBe(940 + paid);
    expect(done.winners[0]).toMatchObject({ race: 100, name: done.field[winner]!.name });

    // Then the next race opens, with a new commitment and nobody's bets.
    advance(horses.RACE_CYCLE_MS - horses.BETTING_MS - horses.RACE_OVER_MS);
    expect(view(a)).toMatchObject({ race: 101, phase: 'betting', run: null, bets: {} });
    expect(view(a).fairness.commitment).not.toBe(committed);
  });

  it('keeps to the stakes, the bet limit and your chips', () => {
    const a = atTheBook('Ann');
    bet(a, 0, 2);
    expect(a.last('error')?.message).toMatch(/5 to 1000/);
    for (let i = 0; i < 6; i++) bet(a, i % 6, 5);
    bet(a, 0, 5);
    expect(a.last('error')?.message).toMatch(/At most 6/);
    const b = atTheBook('Bo');
    b.session.chips = 3;
    bet(b, 1, 5);
    expect(b.last('error')?.code).toBe('insufficient_chips');
  });

  it('pays you even if you walk away before the finish', () => {
    const a = atTheBook('Ann');
    for (let r = 0; r < 6; r++) bet(a, r, 100);
    a.send({ type: 'stand' });
    advance(horses.BETTING_MS + horses.RACE_OVER_MS);
    expect(a.session.chips).toBeGreaterThan(400);
  });
});

describe('the Track Window at Chip Downs', () => {
  it('runs the same races as the race book, and pays on them', () => {
    const window = CASINO_FLOOR.tables.find((t) => t.id === 'horses-2')!;
    const a = atTheBook('Ann');
    const b = new FakeClient(server).hello('Bo');
    b.send({ type: 'joinPublic' });
    Object.assign(b.session, { x: window.x, z: window.z + 2.5, level: 0 });
    b.send({ type: 'sit', tableId: 'horses-2' });
    expect(b.session.tableId).toBe('horses-2');
    const atWindow = (): HorsesView =>
      b
        .received('tableState')
        .filter((x) => x.tableId === 'horses-2')
        .at(-1)!.state as HorsesView;
    // The same race, the same horses, the same committed seed.
    expect(atWindow().race).toBe(view(a).race);
    expect(atWindow().field).toEqual(view(a).field);
    expect(atWindow().fairness.commitment).toBe(view(a).fairness.commitment);
    // A bet on every horse at the window: one wins, as at the book.
    for (let r = 0; r < 6; r++)
      b.send({
        type: 'tableAction',
        tableId: 'horses-2',
        action: { game: 'horses', action: { type: 'bet', runner: r, amount: 10 } },
      });
    expect(b.session.chips).toBe(1000 - 60);
    advance(horses.BETTING_MS + horses.RACE_OVER_MS + 1000);
    const there = atWindow();
    expect(there.run!.order).toEqual(view(a).run!.order);
    expect(there.run!.seed).toBe(view(a).run!.seed);
    const winner = there.field[there.run!.order[0]!]!;
    expect(b.session.chips).toBe(1000 - 60 + Math.round(10 * winner.pays));
    // Each window keeps its own bets.
    expect(view(a).bets[b.session.id]).toBeUndefined();
  });
});
