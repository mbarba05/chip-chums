import {
  AIRCRAFT,
  AIRCRAFT_RETURN_MS,
  AIRCRAFT_STANDS,
  CHUTE_OPENS,
  HOUSES,
  ROOF_LEVEL,
  TOWERS,
  isWalkable,
  CASINO_FLOOR,
  type AircraftId,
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
function joined(name = 'Ann', cash = 1000): FakeClient {
  const c = new FakeClient(server).hello(name);
  c.send({ type: 'joinPublic' });
  c.session.account.cash = cash;
  return c;
}
const stand = (model: AircraftId) => AIRCRAFT_STANDS.find((s) => s.model === model)!;
function beside(c: FakeClient, s: { x: number; z: number }): void {
  Object.assign(c.session, { x: s.x, z: s.z - 3, level: 0 });
}
let seq = 0;
/** Fly there in believable steps. */
function flyTo(c: FakeClient, to: { x: number; y: number; z: number }): void {
  const from = { ...c.last('aircraftUpdate')!.aircraft };
  const last =
    c
      .received('airMoves')
      .at(-1)
      ?.aircraft.find((a) => a.id === from.id) ?? from;
  const n = Math.ceil(Math.hypot(to.x - last.x, to.y - last.y, to.z - last.z));
  for (let i = 1; i <= n; i++) {
    time += 70;
    const k = i / n;
    c.send({
      type: 'fly',
      seq: ++seq,
      x: last.x + (to.x - last.x) * k,
      y: last.y + (to.y - last.y) * k,
      z: last.z + (to.z - last.z) * k,
      rotY: 0,
      pitch: 0,
      roll: 0,
      speed: 14,
    });
  }
  server.tick();
}

describe('the airfield', () => {
  it('hires an aircraft out for its fee, once a hire', () => {
    const a = joined();
    const b = joined('Bo');
    const s = stand('hopper');
    a.send({ type: 'boardAircraft', id: s.id });
    expect(a.last('error')?.code).toBe('too_far');
    beside(a, s);
    a.send({ type: 'boardAircraft', id: s.id });
    expect(b.last('aircraftUpdate')!.aircraft).toMatchObject({ id: s.id, pilot: a.session.id });
    expect(a.session.account.cash).toBe(1000 - AIRCRAFT.hopper.rent);
    // Nobody else's meanwhile; and out and back in costs nothing more.
    beside(b, s);
    b.send({ type: 'boardAircraft', id: s.id });
    expect(b.last('error')?.message).toMatch(/flying it/);
    a.send({ type: 'leaveAircraft' });
    expect(a.session.carId).toBeNull();
    expect(isWalkable(CASINO_FLOOR, a.session.x, a.session.z)).toBe(true);
    b.send({ type: 'boardAircraft', id: s.id });
    expect(b.last('error')?.message).toMatch(/hired/);
    beside(a, s);
    a.send({ type: 'boardAircraft', id: s.id });
    expect(a.session.account.cash).toBe(1000 - AIRCRAFT.hopper.rent);
  });

  it('will not hire one out for less than its fee', () => {
    const a = joined('Ann', 5);
    beside(a, stand('heli'));
    a.send({ type: 'boardAircraft', id: stand('heli').id });
    expect(a.last('error')?.code).toBe('insufficient_chips');
    expect(a.session.carId).toBeNull();
  });

  it('sells them: yours to fly for nothing, kept when your cars change', () => {
    const a = joined('Ann', AIRCRAFT.heli.price + 10);
    a.send({ type: 'buyAircraft', model: 'heli' });
    expect(a.last('error')?.code).toBe('too_far');
    beside(a, stand('heli'));
    a.send({ type: 'buyAircraft', model: 'heli' });
    expect(a.last('garage')!.garage.aircraft).toEqual(['heli']);
    a.send({ type: 'buyAircraft', model: 'heli' });
    expect(a.last('error')?.message).toMatch(/already/);
    a.send({ type: 'boardAircraft', id: stand('heli').id });
    expect(a.session.account.cash).toBe(10);
    a.send({ type: 'leaveAircraft' });
    // Buying and selling a car leaves it be.
    const dealer = CASINO_FLOOR.stations.find((s) => s.kind === 'dealership')!;
    Object.assign(a.session, { x: dealer.x, z: dealer.z });
    a.session.account.cash = 5000;
    a.send({ type: 'buyCar', model: 'bubble', color: '#ff9fc6' });
    const { garage } = a.last('garage')!;
    expect(garage.cars).toHaveLength(1);
    a.send({ type: 'sellCar', carId: garage.cars[0]!.id });
    expect(a.last('garage')!.garage).toMatchObject({ cars: [], aircraft: ['heli'] });
  });

  it('shows everyone where it flies, and puts it right if it cheats', () => {
    const a = joined();
    const b = joined('Bo');
    const s = stand('heli');
    beside(a, s);
    a.send({ type: 'boardAircraft', id: s.id });
    flyTo(a, { x: s.x, y: 30, z: s.z + 20 });
    expect(b.last('airMoves')!.aircraft[0]).toMatchObject({ id: s.id, y: 30, z: s.z + 20 });
    expect(a.received('airCorrection')).toHaveLength(0);
    expect(a.session).toMatchObject({ x: s.x, z: s.z + 20 });
    const send = (x: number, y: number, z: number) =>
      a.send({ type: 'fly', seq: ++seq, x, y, z, rotY: 0, pitch: 0, roll: 0, speed: 0 });
    send(s.x + 200, 30, s.z);
    expect(a.last('airCorrection')!.at).toMatchObject({ y: 30, z: s.z + 20 });
    send(s.x, 90, s.z + 20);
    send(s.x, -8, s.z + 20);
    expect(a.received('airCorrection')).toHaveLength(3);
  });

  it('will not fly through a tower', () => {
    const a = joined();
    const s = stand('heli');
    const t = TOWERS[7]!;
    beside(a, s);
    a.send({ type: 'boardAircraft', id: s.id });
    flyTo(a, { x: s.x, y: 60, z: s.z });
    flyTo(a, { x: t.minX - 5, y: 60, z: (t.minZ + t.maxZ) / 2 });
    flyTo(a, { x: t.minX - 5, y: 15, z: (t.minZ + t.maxZ) / 2 });
    expect(a.received('airCorrection')).toHaveLength(0);
    flyTo(a, { x: (t.minX + t.maxX) / 2, y: 15, z: (t.minZ + t.maxZ) / 2 });
    expect(a.received('airCorrection').length).toBeGreaterThan(0);
  });

  it('lets you out in mid-air under a parachute, down onto your feet', () => {
    const a = joined();
    const b = joined('Bo');
    const s = stand('heli');
    beside(a, s);
    a.send({ type: 'boardAircraft', id: s.id });
    flyTo(a, { x: 0, y: 40, z: 300 });
    a.send({ type: 'leaveAircraft' });
    expect(b.last('chuteOpen')).toMatchObject({
      playerId: a.session.id,
      at: { x: 0, y: 40, z: 300 },
      crash: null,
    });
    // It's back on its stand, for anybody.
    expect(b.last('aircraftUpdate')!.aircraft).toMatchObject({ x: s.x, z: s.z, hirer: null });
    // Still up in the air: no walking off.
    a.send({ type: 'move', seq: 1, x: 0.2, z: 300, rotY: 0 });
    expect(a.session).toMatchObject({ x: 0, z: 300 });
    for (let y = 40; y > 0; y -= 0.3) {
      time += 70;
      a.send({ type: 'chute', x: 0, y, z: 300 });
    }
    server.tick();
    expect(b.last('airMoves')!.chutes[0]!.y).toBeLessThan(1);
    a.send({ type: 'chuteDown' });
    expect(b.last('chuteGone')).toMatchObject({ playerId: a.session.id });
    expect(a.session.carId).toBeNull();
    expect(isWalkable(CASINO_FLOOR, a.session.x, a.session.z)).toBe(true);
    expect(Math.hypot(a.session.x, a.session.z - 300)).toBeLessThan(15);
  });

  it('puts you out on a roof, and back in, or off the edge of it', () => {
    const a = joined();
    const s = stand('heli');
    const t = TOWERS[7]!;
    beside(a, s);
    a.send({ type: 'boardAircraft', id: s.id });
    flyTo(a, { x: s.x, y: 60, z: s.z });
    const roof = { x: (t.minX + t.maxX) / 2, y: t.height, z: (t.minZ + t.maxZ) / 2 };
    flyTo(a, { ...roof, y: 60 });
    flyTo(a, roof);
    a.send({ type: 'leaveAircraft' });
    expect(a.session).toMatchObject({ carId: null, level: ROOF_LEVEL });
    expect(a.last('correction')!.level).toBe(ROOF_LEVEL);
    expect(isWalkable(CASINO_FLOOR, a.session.x, a.session.z, ROOF_LEVEL)).toBe(true);
    // A stroll, and back in.
    time += 100;
    a.send({ type: 'move', seq: 1, x: a.session.x + 0.2, z: a.session.z, rotY: 0 });
    expect(a.session.level).toBe(ROOF_LEVEL);
    a.send({ type: 'boardAircraft', id: s.id });
    expect(a.session.carId).toBe(s.id);
    a.send({ type: 'leaveAircraft' });
    // Off the edge: not from the middle.
    a.send({ type: 'jumpOff' });
    expect(a.last('error')?.message).toMatch(/edge/);
    Object.assign(a.session, { x: t.maxX - 0.8, z: roof.z, rotY: Math.PI / 2 });
    a.send({ type: 'jumpOff' });
    expect(a.last('chuteOpen')!.at.x).toBeGreaterThan(t.maxX);
    for (let y = t.height; y > 0; y -= 0.3) {
      time += 70;
      a.send({ type: 'chute', x: t.maxX + 1, y, z: roof.z });
    }
    a.send({ type: 'chuteDown' });
    expect(a.session).toMatchObject({ carId: null, level: 0 });
    expect(isWalkable(CASINO_FLOOR, a.session.x, a.session.z)).toBe(true);
    a.send({ type: 'jumpOff' });
    expect(a.last('error')?.message).toMatch(/not on a roof/);
  });

  it('lands a parachute on a house', () => {
    const a = joined();
    const s = stand('heli');
    const h = HOUSES[0]!;
    beside(a, s);
    a.send({ type: 'boardAircraft', id: s.id });
    flyTo(a, { x: s.x, y: 60, z: s.z });
    flyTo(a, { x: h.x, y: 60, z: h.z });
    a.send({ type: 'leaveAircraft' });
    for (let y = 60; y > 7.4; y -= 0.3) {
      time += 70;
      a.send({ type: 'chute', x: h.x, y, z: h.z });
    }
    a.send({ type: 'chuteDown' });
    expect(a.session.level).toBe(ROOF_LEVEL);
    expect(Math.hypot(a.session.x - h.x, a.session.z - h.z)).toBeLessThan(3);
  });

  it('throws you clear of a crash, and takes one left lying about back', () => {
    const a = joined();
    const s = stand('hopper');
    beside(a, s);
    a.send({ type: 'boardAircraft', id: s.id });
    flyTo(a, { x: s.x + 30, y: 0, z: s.z + 30 });
    a.send({ type: 'crashAircraft' });
    expect(a.last('chuteOpen')!.crash).toMatchObject({ y: 0 });
    expect(a.last('chuteOpen')!.at.y).toBeGreaterThanOrEqual(CHUTE_OPENS);
    a.send({ type: 'chuteDown' });
    beside(a, s);
    a.send({ type: 'boardAircraft', id: s.id });
    flyTo(a, { x: s.x + 30, y: 0, z: s.z + 30 });
    a.send({ type: 'leaveAircraft' });
    time += AIRCRAFT_RETURN_MS + 1000;
    server.tick();
    expect(a.last('aircraftUpdate')!.aircraft).toMatchObject({ x: s.x, z: s.z, hirer: null });
  });

  it('gets its aircraft back when a pilot leaves', () => {
    const a = joined();
    const b = joined('Bo');
    const s = stand('stunt');
    beside(a, s);
    a.send({ type: 'boardAircraft', id: s.id });
    server.disconnect(a.session);
    expect(b.last('aircraftUpdate')!.aircraft).toMatchObject({ pilot: null, hirer: null });
  });
});
