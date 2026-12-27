import {
  CASH_PER_POINT,
  GOLD,
  RINGS,
  RING_FEE,
  RING_GAP_MS,
  RING_IDLE_MS,
  RING_SPOT,
  WHEEL_FARE,
  WHEEL_GATE,
  WHEEL_TURN_MS,
  powerFor,
  ringBottles,
  wheelSeat,
} from '@chip-chums/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import type { CarLot } from './cars/carLot';
import { GameServer } from './gameServer';
import { FakeClient } from './testUtils';

let time: number;
let server: GameServer;
let a: FakeClient;
let b: FakeClient;
beforeEach(() => {
  time = 1_000_000_000;
  server = new GameServer({ now: () => time, npcs: false });
  a = join('Ann');
  b = join('Ben');
});
function join(name: string): FakeClient {
  const c = new FakeClient(server).hello(name);
  c.send({ type: 'joinPublic' });
  return c;
}
const put = (c: FakeClient, at: { x: number; z: number }) =>
  Object.assign(c.session, { x: at.x, z: at.z, level: 0 });
const cash = (c: FakeClient) => c.session.account.cash;

describe('the big wheel', () => {
  it('takes your fare at the gate, and sits a friend beside you', () => {
    const had = cash(a);
    put(a, { x: 0, z: 30 });
    a.send({ type: 'rideWheel' });
    expect(a.session.perchId).toBeNull();
    for (const c of [a, b]) {
      put(c, WHEEL_GATE);
      c.send({ type: 'rideWheel' });
    }
    expect(cash(a)).toBe(had - WHEEL_FARE);
    const [one, two] = [a, b].map((c) => c.session.perchId!);
    expect(wheelSeat(one!, time)!.y).toBeLessThan(2.6);
    expect(two!.split('-')[1]).toBe(one!.split('-')[1]);
    expect(two).not.toBe(one);
    expect(a.last('perched')).toMatchObject({ playerId: b.session.id, seatId: two });
  });

  it('lets you stay on as long as you like, and off where you got on', () => {
    put(a, WHEEL_GATE);
    a.send({ type: 'rideWheel' });
    const had = cash(a);
    time += WHEEL_TURN_MS * 2.5;
    server.tick();
    expect(a.session.perchId).not.toBeNull();
    expect(cash(a)).toBe(had);
    a.send({ type: 'stand' });
    expect(a.session).toMatchObject({ perchId: null, x: WHEEL_GATE.x, z: WHEEL_GATE.z });
  });

  it('is no hiding place, nor free', () => {
    put(a, WHEEL_GATE);
    const lot = [...(server as unknown as { carLots: Map<string, CarLot> }).carLots.values()][0]!;
    lot.police.crime(a.session, 'theft');
    a.send({ type: 'rideWheel' });
    expect(a.session.perchId).toBeNull();
    lot.police.clear(a.session.id);
    a.session.account.cash = WHEEL_FARE - 1;
    a.send({ type: 'rideWheel' });
    expect(a.session.perchId).toBeNull();
  });
});

describe('the ring toss', () => {
  const start = (c = a) => {
    put(c, RING_SPOT);
    c.send({ type: 'ringStart' });
    return c.last('ringRound')?.round;
  };
  /** Right on this bottle. */
  const at = (c: FakeClient, bottle: number, gold: number) => {
    const { u, d } = ringBottles(gold)[bottle]!;
    time += RING_GAP_MS;
    c.send({ type: 'ringThrow', aim: u / 1.7, power: powerFor(d) });
  };

  it('pays by the bottle, once each, and everyone sees it', () => {
    const had = cash(a);
    const { gold } = start()!;
    expect(cash(a)).toBe(had - RING_FEE);
    for (const bottle of [0, 0, 5]) at(a, bottle, gold);
    expect(b.received('ringThrown').map((m) => m.hit)).toEqual([0, null, 5]);
    expect(b.last('ringRound')?.round).toMatchObject({ left: RINGS - 3, done: [0, 5], score: 3 });
    for (let i = 0; i < 2; i++) {
      time += RING_GAP_MS;
      a.send({ type: 'ringThrow', aim: 1, power: 1 });
    }
    expect(a.last('ringResult')).toMatchObject({ score: 3, hits: 2, plush: false });
    expect(cash(a)).toBe(had - RING_FEE + 3 * CASH_PER_POINT);
    expect(b.last('ringRound')?.round).toBeNull();
  });

  it('gives a plush for the gold one', () => {
    const { gold } = start()!;
    at(a, GOLD, gold);
    a.send({ type: 'ringDone' });
    expect(a.last('ringResult')?.plush).toBe(true);
    expect(a.last('plushWon')?.won).toBe(1);
    expect(a.session.account.stats.plushWon).toBe(1);
  });

  it('is one at a time, no quicker than a hand can throw', () => {
    start();
    start(b);
    expect(b.received('ringRound').at(-1)?.round?.playerId).toBe(a.session.id);
    b.send({ type: 'ringThrow', aim: 0, power: 0.5 });
    for (let i = 0; i < 4; i++) a.send({ type: 'ringThrow', aim: 1, power: 1 });
    expect(a.last('ringRound')?.round?.left).toBe(RINGS - 1);
  });

  it('is over if you wander off, nod off or leave', () => {
    start();
    put(a, { x: RING_SPOT.x + 8, z: RING_SPOT.z });
    server.tick();
    expect(a.last('ringRound')?.round).toBeNull();
    start();
    time += RING_IDLE_MS + 100;
    server.tick();
    expect(a.last('ringRound')?.round).toBeNull();
    start();
    a.send({ type: 'leaveLobby' });
    expect(b.last('ringRound')?.round).toBeNull();
    expect(start(b)?.playerId).toBe(b.session.id);
  });
});
