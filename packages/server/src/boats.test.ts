import {
  BOATS,
  BOAT_RETURN_MS,
  CASINO_FLOOR,
  MOORINGS,
  inSea,
  isWalkable,
  onPier,
  type BoatId,
} from '@chip-chums/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { MemoryAccountStore } from './accounts/memoryStore';
import type { CarLot } from './cars/carLot';
import { GameServer } from './gameServer';
import { FakeClient } from './testUtils';

let time: number;
let server: GameServer;
beforeEach(() => {
  time = 1_000_000;
  server = new GameServer({ now: () => time, store: new MemoryAccountStore(), npcs: false });
});
function joined(name = 'Ann', cash = 1000): FakeClient {
  const c = new FakeClient(server).hello(name);
  c.send({ type: 'joinPublic' });
  c.session.account.cash = cash;
  return c;
}
const mooring = (model: BoatId) => MOORINGS.find((m) => m.model === model)!;
function beside(c: FakeClient, m: (typeof MOORINGS)[number]): void {
  Object.assign(c.session, { x: m.x, z: m.edge - Math.sign(m.z - m.edge) * 0.8, level: 0 });
}
function aboard(c: FakeClient, model: BoatId = 'speedboat') {
  const m = mooring(model);
  beside(c, m);
  c.send({ type: 'boardBoat', id: m.id });
  expect(c.session.carId).toBe(m.id);
  return m;
}
let seq = 0;
/** Sail there in believable steps (straight: go round the pier). */
function sailTo(c: FakeClient, to: { x: number; z: number }): void {
  const from = { x: c.session.x, z: c.session.z };
  const n = Math.ceil(Math.hypot(to.x - from.x, to.z - from.z));
  for (let i = 1; i <= n; i++) {
    time += 100;
    const x = from.x + ((to.x - from.x) * i) / n;
    const z = from.z + ((to.z - from.z) * i) / n;
    c.send({ type: 'sail', seq: ++seq, x, z, rotY: 0, speed: 10 });
  }
  server.tick();
}

describe('the boats', () => {
  it('are hired out for a fee, once a hire', () => {
    const a = joined();
    const b = joined('Bo');
    const m = mooring('skiff');
    a.send({ type: 'boardBoat', id: m.id });
    expect(a.last('error')?.code).toBe('too_far');
    aboard(a, 'skiff');
    expect(a.session.account.cash).toBe(1000 - BOATS.skiff.rent);
    expect(b.last('boatUpdate')!.boat).toMatchObject({ id: m.id, skipper: a.session.id });
    beside(b, m);
    b.send({ type: 'boardBoat', id: m.id });
    expect(b.last('error')?.message).toMatch(/in it/);
    a.send({ type: 'leaveBoat' });
    expect(a.session.carId).toBeNull();
    expect(onPier(a.session.x, a.session.z)).toBe(true);
    b.send({ type: 'boardBoat', id: m.id });
    expect(b.last('error')?.message).toMatch(/hired/);
    aboard(a, 'skiff');
    expect(a.session.account.cash).toBe(1000 - BOATS.skiff.rent);
  });

  it('cost more than you’ve got, sometimes', () => {
    const a = joined('Ann', 5);
    const m = mooring('jetski');
    beside(a, m);
    a.send({ type: 'boardBoat', id: m.id });
    expect(a.last('error')?.code).toBe('insufficient_chips');
    expect(a.session.carId).toBeNull();
  });

  it('are free to take out once you’ve bought one like it', () => {
    const a = joined('Ann', BOATS.jetski.price);
    a.send({ type: 'buyBoat', model: 'jetski' });
    expect(a.last('error')?.code).toBe('too_far');
    beside(a, mooring('jetski'));
    a.send({ type: 'buyBoat', model: 'jetski' });
    expect(a.last('garage')!.garage.boats).toEqual(['jetski']);
    aboard(a, 'jetski');
    expect(a.session.account.cash).toBe(0);
    a.send({ type: 'buyBoat', model: 'jetski' });
    expect(a.last('error')?.message).toMatch(/already/);
  });

  it('take you with them, and everyone sees it', () => {
    const a = joined();
    const b = joined('Bo');
    const m = aboard(a);
    sailTo(a, { x: m.x, z: 200 });
    expect(a.session.z).toBeCloseTo(200);
    expect(b.last('boatMoves')!.boats[0]).toMatchObject({ id: m.id, z: 200 });
    expect(a.received('boatCorrection')).toEqual([]);
  });

  it('can’t jump about, go through the pier, or up the beach', () => {
    const a = joined();
    const m = aboard(a);
    const bad = [
      { x: m.x, z: 260 },
      { x: m.x, z: 141 },
    ];
    for (const at of bad) {
      time += 100;
      a.send({ type: 'sail', seq: ++seq, ...at, rotY: 0, speed: 0 });
      expect(a.session).toMatchObject({ x: m.x, z: m.z });
    }
    expect(a.received('boatCorrection')).toHaveLength(2);
    sailTo(a, { x: m.x, z: 200 });
    sailTo(a, { x: -320, z: 200 });
    expect(a.session.x).toBeLessThan(-348);
  });

  it('let you out into the water, but not past the buoys', () => {
    const a = joined();
    aboard(a);
    sailTo(a, { x: -386, z: 200 });
    sailTo(a, { x: -490, z: 200 });
    a.send({ type: 'leaveBoat' });
    expect(a.last('error')?.message).toMatch(/Too far out/);
    expect(a.session.carId).not.toBeNull();
    sailTo(a, { x: -420, z: 200 });
    a.send({ type: 'leaveBoat' });
    expect(a.session.carId).toBeNull();
    expect(inSea(a.session.x, a.session.z)).toBe(true);
    // And back in, from the water.
    a.send({ type: 'boardBoat', id: mooring('speedboat').id });
    expect(a.session.carId).toBe(mooring('speedboat').id);
  });

  it('are towed back when they’re left, or their skipper goes', () => {
    const a = joined();
    const b = joined('Bo');
    const m = aboard(a);
    sailTo(a, { x: m.x, z: 200 });
    a.send({ type: 'leaveBoat' });
    time += BOAT_RETURN_MS - 1000;
    server.tick();
    expect(b.last('boatUpdate')!.boat.hirer).toBe(a.session.id);
    time += 2000;
    server.tick();
    expect(b.last('boatUpdate')!.boat).toMatchObject({ x: m.x, z: m.z, hirer: null });
    aboard(a);
    sailTo(a, { x: m.x, z: 200 });
    a.send({ type: 'leaveLobby' });
    server.tick();
    expect(b.last('boatUpdate')!.boat).toMatchObject({ z: m.z, skipper: null, hirer: null });
  });

  it('don’t hide you from the police, who can still bust you: back to the beach you go', () => {
    const a = joined();
    aboard(a);
    sailTo(a, { x: -386, z: 200 });
    const lot = [...(server as unknown as { carLots: Map<string, CarLot> }).carLots.values()][0]!;
    expect(lot.police.outside(a.session)).toBe(true);
    lot.police.crime(a.session, 'theft');
    const police = lot.police as unknown as {
      wanted: Map<string, unknown>;
      bust(w: unknown, stars: number): void;
    };
    police.bust(police.wanted.get(a.session.id), 1);
    expect(a.last('busted')).toBeDefined();
    expect(a.session.carId).toBeNull();
    expect(inSea(a.session.x, a.session.z)).toBe(false);
    expect(isWalkable(CASINO_FLOOR, a.session.x, a.session.z)).toBe(true);
    server.tick();
    expect(a.last('boatUpdate')!.boat).toMatchObject({ hirer: null, z: mooring('speedboat').z });
  });

  it('outrun them: far enough out, they lose you', () => {
    const a = joined();
    aboard(a);
    sailTo(a, { x: -386, z: 220 });
    sailTo(a, { x: -510, z: 220 });
    const lot = [...(server as unknown as { carLots: Map<string, CarLot> }).carLots.values()][0]!;
    lot.police.crime(a.session, 'theft');
    for (let i = 0; i < 900 && lot.police.stars(a.session.id); i++) {
      time += 100;
      server.tick();
    }
    expect(lot.police.stars(a.session.id)).toBe(0);
    expect(a.last('busted')).toBeUndefined();
  });
});
