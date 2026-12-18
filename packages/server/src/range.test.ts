import {
  CASINO_FLOOR,
  RANGE_AMMO,
  RANGE_FEE,
  RANGE_LANES,
  RANGE_ROUND_MS,
  TARGET_RADIUS,
  isWalkable,
  rangePoints,
  rangePrize,
  rangeTargets,
  targetUp,
} from '@chip-chums/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { GameServer } from './gameServer';
import { FakeClient } from './testUtils';

let time = 0;
let server: GameServer;
let a: FakeClient;
let b: FakeClient;
const lane = RANGE_LANES[2]!;

beforeEach(() => {
  time = 1_000_000;
  server = new GameServer({ now: () => time, npcs: false });
  a = new FakeClient(server).hello('Ann');
  b = new FakeClient(server).hello('Ben');
  a.send({ type: 'joinPublic' });
  b.send({ type: 'joinPublic' });
  Object.assign(a.session, { x: lane.x, z: lane.z, level: 0 });
  a.clear();
  b.clear();
});

/** Start a round and return its targets. */
function startRound(c = a) {
  c.send({ type: 'rangeStart', lane: lane.lane });
  const round = c.last('rangeRound')!;
  return rangeTargets(round.seed);
}

describe('Chip Range', () => {
  it('has its lanes on walkable ground, off Oak Street', () => {
    for (const l of RANGE_LANES) expect(isWalkable(CASINO_FLOOR, l.x, l.z)).toBe(true);
    expect(isWalkable(CASINO_FLOOR, lane.x, lane.z - 5)).toBe(false); // downrange
  });

  it('charges for a round, scores real hits, and pays by the score', () => {
    const cash = a.session.account.cash;
    const targets = startRound();
    expect(a.session.account.cash).toBe(cash - RANGE_FEE);
    // A bullseye on the first target while it's up, then the same target again (no).
    const t0 = targets[0]!;
    const at = t0.upAt + 400;
    time += at;
    a.send({ type: 'rangeShot', t: at, hit: { id: t0.id, u: 0, v: 0 } });
    a.send({ type: 'rangeShot', t: at + 10, hit: { id: t0.id, u: 0, v: 0 } });
    // A miss, and a "hit" on a target that isn't up yet, and one off its edge.
    const later = targets.find((t) => t.upAt > at + 3000)!;
    a.send({ type: 'rangeShot', t: at + 20, hit: null });
    a.send({ type: 'rangeShot', t: at + 30, hit: { id: later.id, u: 0, v: 0 } });
    a.send({
      type: 'rangeShot',
      t: at + 40,
      hit: { id: targets[1]!.id, u: TARGET_RADIUS * 2, v: 0 },
    });
    expect(b.received('rangeFired')).toHaveLength(5);
    a.send({ type: 'rangeDone' });
    const score = rangePoints(t0, 0, 0);
    expect(a.last('rangeResult')).toEqual({
      type: 'rangeResult',
      score,
      hits: 1,
      shots: 5,
      prize: rangePrize(score),
      best: score,
    });
    expect(a.session.account.cash).toBe(cash - RANGE_FEE + rangePrize(score));
  });

  it('turns down shots from the wrong time, and past the ammo', () => {
    const targets = startRound();
    const t0 = targets[0]!;
    // Claiming a shot from 10 s in, when it's only just started.
    a.send({ type: 'rangeShot', t: t0.upAt + 10_000, hit: null });
    time += t0.upAt + 300;
    for (let i = 0; i < RANGE_AMMO + 5; i++)
      a.send({ type: 'rangeShot', t: t0.upAt + 300, hit: null });
    a.send({ type: 'rangeDone' });
    expect(a.last('rangeResult')!.shots).toBe(RANGE_AMMO);
  });

  it('settles up by itself when time runs out, or you walk away', () => {
    startRound();
    time += RANGE_ROUND_MS + 5000;
    server.tick();
    expect(a.last('rangeResult')).toBeDefined();
    a.clear();
    startRound();
    time += 1000;
    a.send({ type: 'move', x: lane.x, z: lane.z + 4, rotY: 0, seq: 1 });
    expect(a.last('rangeResult')).toBeDefined();
  });

  it('one shooter to a lane, and you must be at it, with the fee', () => {
    startRound();
    Object.assign(b.session, { x: lane.x + 0.5, z: lane.z, level: 0 });
    b.send({ type: 'rangeStart', lane: lane.lane });
    expect(b.last('error')?.message).toMatch(/lane/);
    b.send({ type: 'rangeStart', lane: 0 });
    expect(b.last('error')?.code).toBe('too_far');
    Object.assign(b.session, { x: RANGE_LANES[0]!.x, z: RANGE_LANES[0]!.z });
    b.session.account.cash = RANGE_FEE - 1;
    b.send({ type: 'rangeStart', lane: 0 });
    expect(b.last('error')?.message).toMatch(/costs/);
  });

  it('has targets near and far, up a while each, through the round', () => {
    const targets = rangeTargets(12345);
    expect(targets.length).toBeGreaterThan(18);
    expect(new Set(targets.map((t) => t.far)).size).toBe(3);
    for (const t of targets) {
      expect(t.downAt - t.upAt).toBeGreaterThan(1000);
      expect(targetUp(t, (t.upAt + t.downAt) / 2)).toBe(true);
      expect(t.downAt).toBeLessThanOrEqual(RANGE_ROUND_MS);
    }
  });
});
