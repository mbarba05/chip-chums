import { CASINO_FLOOR, replayCraps, type CrapsView } from '@chip-chums/shared';
import { createHash } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { GameServer } from '../gameServer';
import { FakeClient } from '../testUtils';
import { CRAPS_TIMING } from './crapsTable';

let time: number;
let server: GameServer;
const TABLE = 'craps-1';
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

/** A player sitting at the craps table on the Games Floor. */
function seated(name: string): FakeClient {
  const c = new FakeClient(server).hello(name);
  c.send({ type: 'joinPublic' });
  const t = CASINO_FLOOR.tables.find((x) => x.id === TABLE)!;
  Object.assign(c.session, { x: t.x, z: t.z + t.interactRadius - 0.5, level: 1 });
  c.send({ type: 'sit', tableId: TABLE });
  return c;
}

function view(c: FakeClient): CrapsView {
  const m = c
    .received('tableState')
    .filter((x) => x.tableId === TABLE)
    .at(-1);
  if (!m || m.game !== 'craps') throw new Error('no craps view');
  return m.state;
}

const bet = (c: FakeClient, bets: object[]) =>
  c.send({ type: 'tableAction', tableId: TABLE, action: { game: 'craps', bets, type: 'bets' } });
const betAction = (c: FakeClient, bets: object[]) =>
  c.send({
    type: 'tableAction',
    tableId: TABLE,
    action: { game: 'craps', action: { type: 'bets', bets } },
  });
const roll = (c: FakeClient) =>
  c.send({
    type: 'tableAction',
    tableId: TABLE,
    action: { game: 'craps', action: { type: 'roll' } },
  });

function advance(ms: number): void {
  time += ms;
  server.tick();
}

beforeEach(() => {
  time = 1_000_000;
  server = new GameServer({ now: () => time, startingChips: 1000 });
});

describe('craps table', () => {
  it('seats you and hands you the dice when nobody has them', () => {
    const a = seated('Ann');
    expect(a.session.tableId).toBe(TABLE);
    expect(view(a).shooterId).toBe(a.session.id);
    const b = seated('Ben');
    expect(view(b).shooterId).toBe(a.session.id); // Ann keeps them
    a.send({ type: 'stand' });
    expect(view(b).shooterId).toBe(b.session.id);
  });

  it('takes chips for a bet and throws the dice after the betting time', () => {
    const a = seated('Ann');
    betAction(a, [{ type: 'pass', amount: 20 }]);
    expect(a.session.chips).toBe(980);
    const v = view(a);
    expect(v.bets[a.session.id]).toEqual([{ type: 'pass', amount: 20 }]);
    expect(v.rollAt).toBe(time + CRAPS_TIMING.bettingMs);
    const commitment = v.fairness.commitment;
    advance(CRAPS_TIMING.bettingMs);
    const after = view(a);
    expect(after.phase).toBe('rolling');
    const r = after.lastRoll!;
    // The seed was fixed before the roll and produces exactly these dice.
    expect(r.commitment).toBe(commitment);
    expect(sha256(r.seed)).toBe(commitment);
    expect(replayCraps({ seed: r.seed, dice: r.dice }).ok).toBe(true);
    // Chips add up: a decided bet came back (or not); an undecided one is still riding.
    const riding = (after.bets[a.session.id] ?? []).reduce((s, b) => s + b.amount, 0);
    const returned = r.returned[a.session.id] ?? 0;
    expect(a.session.chips).toBe(980 + returned);
    expect(riding + (r.lost[a.session.id] ?? 0) + (returned ? 20 : 0)).toBe(20);
  });

  it('keeps rolling until every bet is decided, and pays the pass line right', () => {
    const a = seated('Ann');
    betAction(a, [{ type: 'pass', amount: 10 }]);
    let start = 990;
    for (let i = 0; i < 200 && view(a).bets[a.session.id]; i++) {
      advance(CRAPS_TIMING.bettingMs);
      advance(CRAPS_TIMING.showResultMs);
    }
    const v = view(a);
    expect(v.bets[a.session.id]).toBeUndefined();
    // Won (20 back) or lost (nothing back): nothing else is possible for a pass bet.
    expect([start, start + 20]).toContain(a.session.chips);
    start = a.session.chips;
    // With nothing riding, the dice wait for the next bet.
    expect(v.rollAt).toBeNull();
    advance(60_000);
    expect(a.session.chips).toBe(start);
  });

  it('only lets the shooter throw, and not before everyone had a moment', () => {
    const a = seated('Ann');
    const b = seated('Ben');
    betAction(b, [{ type: 'field', amount: 5 }]);
    roll(b);
    expect(b.last('error')?.message).toMatch(/Only the shooter/);
    roll(a);
    expect(a.last('error')?.message).toMatch(/moment/);
    advance(CRAPS_TIMING.minBettingMs);
    roll(a);
    expect(view(a).phase).toBe('rolling');
    expect(view(a).lastRoll).not.toBeNull();
  });

  it('enforces the rules for each bet', () => {
    const a = seated('Ann');
    betAction(a, [{ type: 'come', amount: 10 }]);
    expect(a.last('error')?.message).toMatch(/point/);
    betAction(a, [{ type: 'odds', on: 'pass', amount: 10 }]);
    expect(a.last('error')?.message).toMatch(/point/);
    betAction(a, [{ type: 'pass', amount: 1 }]);
    expect(a.last('error')?.message).toMatch(/start at 5/);
    betAction(a, [{ type: 'pass', amount: 5000 }]);
    expect(a.last('error')).toBeDefined();
    expect(a.session.chips).toBe(1000);
  });

  it('still settles the bets of a player who walked away', () => {
    const a = seated('Ann');
    seated('Ben'); // someone stays, so the table stays busy
    betAction(a, [{ type: 'pass', amount: 10 }]);
    a.send({ type: 'stand' });
    for (let i = 0; i < 200 && a.session.chips === 990; i++) {
      advance(CRAPS_TIMING.bettingMs);
      advance(CRAPS_TIMING.showResultMs);
    }
    // Either the bet won and paid out, or it lost; either way it's off the table.
    const t = server.lobbies.lobbies.values().next().value!.tables.get(TABLE)!;
    expect(t.inPlay(a.session.account)).toBe(0);
  });

  it('counts chips on the table as the owner’s when saving', () => {
    const a = seated('Ann');
    betAction(a, [
      { type: 'pass', amount: 10 },
      { type: 'field', amount: 5 },
    ]);
    const t = server.lobbies.lobbies.values().next().value!.tables.get(TABLE)!;
    expect(t.inPlay(a.session.account)).toBe(15);
  });

  it('takes place bets, hardways and long shots, merging bets on the same spot', () => {
    const a = seated('Ann');
    betAction(a, [
      { type: 'place', number: 6, amount: 12 },
      { type: 'prop', prop: 'horn', amount: 4 },
      { type: 'hard', number: 8, amount: 1 },
    ]);
    betAction(a, [{ type: 'place', number: 6, amount: 6 }]);
    expect(view(a).bets[a.session.id]).toEqual([
      { type: 'place', number: 6, amount: 18 },
      { type: 'prop', prop: 'horn', amount: 4 },
      { type: 'hard', number: 8, amount: 1 },
    ]);
    expect(a.session.chips).toBe(1000 - 23);
    betAction(a, [{ type: 'prop', prop: 'horn', amount: 6 }]);
    expect(a.last('error')?.message).toMatch(/multiple of 4/);
    betAction(a, [{ type: 'place', number: 5, amount: 4 }]);
    expect(a.last('error')?.message).toMatch(/start at 5/);
  });

  it('gives people time: 20 seconds to bet, and the shooter waits at least 5', () => {
    expect(CRAPS_TIMING.bettingMs).toBeGreaterThanOrEqual(20_000);
    const a = seated('Ann');
    betAction(a, [{ type: 'pass', amount: 10 }]);
    advance(4000);
    roll(a);
    expect(a.last('error')?.message).toMatch(/moment/);
  });

  it('takes bets down and hands the chips back, but not a pass line with a point', () => {
    const a = seated('Ann');
    const act = (action: object) =>
      a.send({ type: 'tableAction', tableId: TABLE, action: { game: 'craps', action } });
    betAction(a, [
      { type: 'pass', amount: 10 },
      { type: 'buy', number: 4, amount: 20 },
      { type: 'hop', dice: [5, 2], amount: 1 },
    ]);
    expect(view(a).bets[a.session.id]).toContainEqual({ type: 'hop', dice: [2, 5], amount: 1 });
    act({ type: 'remove', spot: 'buy4' });
    act({ type: 'remove', spot: 'hop25' });
    expect(view(a).bets[a.session.id]).toEqual([{ type: 'pass', amount: 10 }]);
    expect(a.session.chips).toBe(990);
    act({ type: 'remove', spot: 'place9' });
    expect(a.last('error')?.message).toMatch(/no bet there/);
    // On the come-out a pass bet can still come down.
    act({ type: 'remove', spot: 'pass' });
    expect(a.session.chips).toBe(1000);
  });

  it('remembers who keeps their bets working on the come-out', () => {
    const a = seated('Ann');
    a.send({
      type: 'tableAction',
      tableId: TABLE,
      action: { game: 'craps', action: { type: 'working', working: true } },
    });
    expect(view(a).working[a.session.id]).toBe(true);
  });

  it('settles each hardway on its own, like a real table: an easy 8 takes only the hard 8', () => {
    const a = seated('Ann');
    const me = a.session.id;
    const hardsOf = (v: CrapsView) =>
      (v.bets[me] ?? []).flatMap((b) => (b.type === 'hard' ? [b.number] : [])).sort();
    const seen = { easy: 0, pair: 0, seven: 0, offOnComeOut: 0 };
    for (let i = 0; i < 400 && (seen.easy < 4 || seen.pair < 2 || seen.seven < 2); i++) {
      // Keep all four hardways up, and a pass line so the game goes on.
      const v0 = view(a);
      const add: object[] = [4, 6, 8, 10]
        .filter((n) => !(hardsOf(v0) as number[]).includes(n))
        .map((n) => ({ type: 'hard', number: n, amount: 5 }));
      if (v0.point === null && !(v0.bets[me] ?? []).some((b) => b.type === 'pass'))
        add.push({ type: 'pass', amount: 10 });
      if (add.length) betAction(a, add);
      const before = view(a);
      const had = hardsOf(before);
      expect(had).toEqual([10, 4, 6, 8].sort());
      advance(CRAPS_TIMING.bettingMs);
      const after = view(a);
      const [d1, d2] = after.lastRoll!.dice;
      const total = d1 + d2;
      // Off on the come-out (not working): nothing happens to them.
      const expected =
        before.point === null ? had : had.filter((n) => total !== 7 && !(total === n && d1 !== d2));
      expect(hardsOf(after), `roll ${d1}+${d2} with point ${before.point}`).toEqual(expected);
      if (before.point === null) seen.offOnComeOut++;
      else if (total === 7) seen.seven++;
      else if ([4, 6, 8, 10].includes(total)) seen[d1 === d2 ? 'pair' : 'easy']++;
      advance(CRAPS_TIMING.showResultMs);
    }
    // It saw every case: easy numbers, hard numbers, sevens.
    expect(seen.easy).toBeGreaterThanOrEqual(4);
    expect(seen.pair).toBeGreaterThanOrEqual(2);
    expect(seen.seven).toBeGreaterThanOrEqual(2);
  });

  it('ignores malformed actions', () => {
    const a = seated('Ann');
    bet(a, [{ type: 'pass', amount: 10 }]);
    expect(a.session.chips).toBe(1000);
  });
});
