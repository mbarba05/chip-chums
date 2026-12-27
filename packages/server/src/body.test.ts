import {
  HEALTH_PER_LEVEL,
  maxHealth,
  CRASH_DAMAGE,
  FAINT_WAKE_HEALTH,
  GYM,
  GYM_EQUIPMENT,
  GYM_SET_FEE,
  GYM_SET_MS,
  LIFT_MIN_MS,
  START_HEALTH,
  MAX_LEVEL,
  SHAKE_HEALTH,
  SHAKE_PRICE,
  SLAP_COOLDOWN_MS,
  SLAP_DOWN_MS,
  slapDamage,
} from '@chip-chums/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { MemoryAccountStore } from './accounts/memoryStore';
import { GameServer } from './gameServer';
import { FakeClient } from './testUtils';

let time: number;
let server: GameServer;
beforeEach(() => {
  time = 1_000_000;
  server = new GameServer({ now: () => time, store: new MemoryAccountStore(), npcs: false });
});

function joined(name: string, at = { x: -10, z: 20 }): FakeClient {
  const c = new FakeClient(server).hello(name);
  c.send({ type: 'joinPublic' });
  Object.assign(c.session, { ...at, level: 0 });
  return c;
}
const health = (c: FakeClient) => c.session.account.stats.body!.health;
function run(ms: number): void {
  for (let t = 0; t < ms; t += 100) {
    time += 100;
    server.tick();
  }
}
/** Ann slaps Ben (standing just east of her), letting them both get up first. */
function slap(a: FakeClient, b: FakeClient): void {
  Object.assign(a.session, { x: -10, z: 20 });
  Object.assign(b.session, { x: -9, z: 20 });
  a.send({ type: 'slap', targetId: b.session.id });
  time += Math.max(SLAP_COOLDOWN_MS, SLAP_DOWN_MS) + 10;
}

describe('health', () => {
  it('starts full, and tells you on joining', () => {
    const c = joined('Ann');
    expect(c.last('body')!.body).toMatchObject({ health: START_HEALTH, endurance: 0, strength: 0 });
  });

  it('takes a knock from a slap (harder from someone strong), and comes back by itself', () => {
    const a = joined('Ann');
    const b = joined('Ben');
    slap(a, b);
    expect(health(b)).toBe(START_HEALTH - slapDamage(0));
    expect(b.last('body')!.body.health).toBe(START_HEALTH - slapDamage(0));
    // A strong slapper throws further and hurts more.
    const weakLanding = b.received('slapped').at(-1)!.to.x;
    a.session.account.stats.body!.strengthXp = 400;
    slap(a, b);
    expect(health(b)).toBe(START_HEALTH - slapDamage(0) - slapDamage(MAX_LEVEL));
    expect(b.received('slapped').at(-1)!.to.x).toBeGreaterThan(weakLanding + 1);
    // Back up slowly by itself.
    const before = health(b);
    run(20_000);
    expect(health(b)).toBeGreaterThan(before + 3);
    expect(health(b)).toBeLessThan(before + 13);
  });

  it('faints at nothing, then comes round with a bit', () => {
    const a = joined('Ann');
    const b = joined('Ben');
    a.session.account.stats.body!.strengthXp = 400;
    for (let i = 0; i < 6 && !a.last('fainted'); i++) slap(a, b);
    expect(a.last('fainted')).toMatchObject({ playerId: b.session.id });
    expect(health(b)).toBe(FAINT_WAKE_HEALTH);
  });

  it('knocks the driver about in a crash', () => {
    const c = joined('Ann');
    c.session.carId = 'street-1';
    c.send({ type: 'carCrash' });
    expect(health(c)).toBe(START_HEALTH - CRASH_DAMAGE);
    // Not again straight away (one crash, many bumps).
    c.send({ type: 'carCrash' });
    expect(health(c)).toBe(START_HEALTH - CRASH_DAMAGE);
  });

  it('sells a protein shake at the gym counter that puts health back', () => {
    const c = joined('Ann');
    c.session.account.stats.body!.health = 40;
    c.send({ type: 'buyShake' });
    expect(c.last('error')?.code).toBe('too_far');
    Object.assign(c.session, { x: GYM.counter.x, z: GYM.counter.z - 1.2 });
    const cash = c.session.account.cash;
    c.send({ type: 'buyShake' });
    expect(c.session.account.cash).toBe(cash - SHAKE_PRICE);
    expect(health(c)).toBe(40 + SHAKE_HEALTH);
  });
});

describe('the gym', () => {
  const treadmill = GYM_EQUIPMENT.find((e) => e.station === 'treadmill')!;
  const bench = GYM_EQUIPMENT.find((e) => e.station === 'bench')!;

  it('charges for a set, holds the machine for you, and trains you for the reps', () => {
    const a = joined('Ann', treadmill.spot);
    const cash = a.session.account.cash;
    a.send({ type: 'gymStart', spot: treadmill.id });
    expect(a.session.account.cash).toBe(cash - GYM_SET_FEE);
    expect(a.last('gymUse')).toMatchObject({ playerId: a.session.id, spot: treadmill.id });
    // Somebody else can't hop on.
    const b = joined('Ben', treadmill.spot);
    b.send({ type: 'gymStart', spot: treadmill.id });
    expect(b.last('error')?.message).toMatch(/using that one/);
    // A full set at full pace.
    time += GYM_SET_MS;
    a.send({ type: 'gymDone', reps: 90 });
    expect(a.last('gymResult')).toMatchObject({
      station: 'treadmill',
      reps: 90,
      xp: 10,
      leveled: true,
    });
    expect(a.last('body')!.body.endurance).toBe(1);
    expect(a.session.account.stats.body!.enduranceXp).toBe(10);
  });

  it('makes room for more health with every level, of either kind', () => {
    const a = joined('Ann', treadmill.spot);
    a.send({ type: 'gymStart', spot: treadmill.id });
    time += GYM_SET_MS;
    a.send({ type: 'gymDone', reps: 90 });
    const { body } = a.last('body')!;
    expect(body.maxHealth).toBe(START_HEALTH + HEALTH_PER_LEVEL);
    expect(body.health).toBe(body.maxHealth);
    expect(maxHealth(MAX_LEVEL, MAX_LEVEL)).toBeGreaterThan(START_HEALTH * 1.5);
    // Healing fills all of it, and no more.
    a.session.account.stats.body!.strengthXp = 400;
    a.session.account.stats.body!.health = 5;
    run(10 * 60_000);
    expect(health(a)).toBe(maxHealth(1, MAX_LEVEL));
  });

  it('gives nothing for a set stopped early, and no more than a set could have', () => {
    const a = joined('Ann', bench.spot);
    a.send({ type: 'gymStart', spot: bench.id });
    time += 3000;
    a.send({ type: 'gymDone', reps: 10 });
    expect(a.last('gymResult')).toBeUndefined();
    expect(a.last('gymUse')!.spot).toBeNull();
    // Ten tries can be done before the time's up: that counts.
    a.send({ type: 'gymStart', spot: bench.id });
    time += LIFT_MIN_MS;
    a.send({ type: 'gymDone', reps: 999 });
    expect(a.last('gymResult')).toMatchObject({ station: 'bench', reps: 10, xp: 10 });
    expect(a.session.account.stats.body!.strengthXp).toBe(10);
  });

  it('calls the set off if you walk away from the machine', () => {
    const a = joined('Ann', treadmill.spot);
    a.send({ type: 'gymStart', spot: treadmill.id });
    time += 200;
    // Walk off a few steps.
    for (let i = 1; i <= 4; i++) {
      time += 400;
      a.send({ type: 'move', x: treadmill.spot.x + i, z: treadmill.spot.z, rotY: 0, seq: i });
    }
    expect(a.last('gymUse')!.spot).toBeNull();
    time += GYM_SET_MS;
    a.send({ type: 'gymDone', reps: 90 });
    expect(a.last('gymResult')).toBeUndefined();
  });
});
