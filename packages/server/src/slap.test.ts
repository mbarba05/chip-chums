import {
  CASINO_FLOOR,
  SLAP_COOLDOWN_MS,
  SLAP_DOWN_MS,
  SLAP_REACH,
  SLAP_THROW,
  isWalkable,
  pedestrianPose,
  pedestrians,
  slapLanding,
} from '@chip-chums/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { GameServer } from './gameServer';
import { FakeClient } from './testUtils';

let time = 0;
let server: GameServer;
let a: FakeClient;
let b: FakeClient;
let seq = 0;

beforeEach(() => {
  time = 1_000_000;
  server = new GameServer({ now: () => time });
  a = new FakeClient(server).hello('Ann');
  b = new FakeClient(server).hello('Ben');
  a.send({ type: 'joinPublic' });
  b.send({ type: 'joinPublic' });
  // Out on Main Street's wide sidewalk, Ann just west of Ben.
  Object.assign(a.session, { x: -10, z: 20, level: 0 });
  Object.assign(b.session, { x: -9, z: 20, level: 0 });
  a.clear();
  b.clear();
});

describe('slapping', () => {
  it('throws them away from you, and everyone sees them fly', () => {
    a.send({ type: 'slap', targetId: b.session.id });
    const slap = a.last('slapped')!;
    expect(slap).toMatchObject({ by: a.session.id, target: b.session.id, from: { x: -9, z: 20 } });
    expect(b.last('slapped')).toEqual(slap);
    // East, the way Ann's paw pushed, a good few meters.
    expect(slap.to.x).toBeGreaterThan(-9 + SLAP_THROW - 0.5);
    expect(slap.to.z).toBeCloseTo(20);
    expect(b.session).toMatchObject({ x: slap.to.x, z: slap.to.z });
  });

  it('keeps them down a moment, ignoring their moves, then lets them up', () => {
    a.send({ type: 'slap', targetId: b.session.id });
    const { x, z } = b.session;
    time += 300;
    b.send({ type: 'move', x: x + 1, z, rotY: 0, seq: ++seq });
    expect(b.session.x).toBe(x);
    time += SLAP_DOWN_MS;
    b.send({ type: 'move', x: x + 1, z, rotY: 0, seq: ++seq });
    expect(b.session.x).toBe(x + 1);
  });

  it('needs you close, not too often, and not at someone sitting, driving or already down', () => {
    Object.assign(b.session, { x: -10 + SLAP_REACH + 1, z: 20 });
    a.send({ type: 'slap', targetId: b.session.id });
    expect(a.last('error')?.code).toBe('too_far');
    Object.assign(b.session, { x: -9, z: 20 });
    a.send({ type: 'slap', targetId: b.session.id });
    expect(a.received('slapped')).toHaveLength(1);
    // Already down: no more.
    Object.assign(b.session, { x: -9, z: 20 });
    time += SLAP_COOLDOWN_MS;
    a.send({ type: 'slap', targetId: b.session.id });
    expect(a.received('slapped')).toHaveLength(1);
    // Up again, but Ann's paw needs a rest first.
    time += SLAP_DOWN_MS;
    a.session.lastSlapAt = time;
    a.send({ type: 'slap', targetId: b.session.id });
    expect(a.received('slapped')).toHaveLength(1);
    time += SLAP_COOLDOWN_MS;
    b.session.carId = 'street-1';
    a.send({ type: 'slap', targetId: b.session.id });
    expect(a.last('error')?.message).toMatch(/car/);
    b.session.carId = null;
    // Not yourself, nor someone who isn't here.
    a.send({ type: 'slap', targetId: a.session.id });
    a.send({ type: 'slap', targetId: 'nobody' });
    expect(a.received('slapped')).toHaveLength(1);
  });
});

describe('slapping patrons', () => {
  it('works on a patron standing around, but not one sitting down playing', () => {
    b.session.isNpc = true;
    b.session.tableId = 'blackjack-1';
    a.send({ type: 'slap', targetId: b.session.id });
    expect(a.last('error')?.message).toMatch(/sitting|playing/);
    b.session.tableId = null;
    a.send({ type: 'slap', targetId: b.session.id });
    expect(a.received('slapped')).toHaveLength(1);
  });
});

describe('where a slap lands you', () => {
  it('stops short of walls, and stays on the floor', () => {
    // Right by the casino's front wall, pushed into it: hardly moves.
    const inside = { x: 0, z: 12, level: 0 };
    const land = slapLanding(CASINO_FLOOR, { x: 0, z: 10 }, inside);
    expect(isWalkable(CASINO_FLOOR, land.x, land.z, 0)).toBe(true);
    expect(land.level).toBe(0);
    expect(Math.hypot(land.x - inside.x, land.z - inside.z)).toBeLessThanOrEqual(SLAP_THROW);
    // On top of each other: thrown backwards from the way they face.
    const back = slapLanding(CASINO_FLOOR, { x: -9, z: 20 }, { x: -9, z: 20, level: 0 }, 0);
    expect(back.z).toBeLessThan(20);
  });
});

// The first slap works out every townsperson's day: seconds on a slow CI runner.
describe('slapping the townsfolk', { timeout: 30_000 }, () => {
  /** A townsperson out walking right now, and Ann put beside them. */
  function besideAWalker() {
    for (const p of pedestrians()) {
      const pose = pedestrianPose(p, time / 1000);
      if (pose.activity !== 'walk') continue;
      Object.assign(a.session, { x: pose.x + 1, z: pose.z, level: 0 });
      return { p, pose };
    }
    throw new Error('nobody out walking');
  }

  it('knocks one flying for everyone, once, and only up close', () => {
    // Find a moment when someone's out walking.
    while (!pedestrians().some((p) => pedestrianPose(p, time / 1000).activity === 'walk'))
      time += 10_000;
    const { p, pose } = besideAWalker();
    a.send({ type: 'slap', targetId: p.id });
    const slap = b.last('slapped')!;
    expect(slap).toMatchObject({ by: a.session.id, target: p.id });
    expect(Math.hypot(slap.from.x - pose.x, slap.from.z - pose.z)).toBeLessThan(4);
    // Down already: no second slap.
    a.clear();
    time += SLAP_COOLDOWN_MS;
    Object.assign(a.session, { x: pose.x + 1, z: pose.z });
    a.send({ type: 'slap', targetId: p.id });
    expect(a.last('slapped')).toBeUndefined();
    // Far away: too far.
    time += SLAP_DOWN_MS;
    Object.assign(a.session, { x: pose.x + 60, z: pose.z });
    a.send({ type: 'slap', targetId: p.id });
    expect(a.last('error')?.code).toBe('too_far');
  });
});
