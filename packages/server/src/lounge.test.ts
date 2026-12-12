import { CASINO_FLOOR, SEAT_REACH } from '@chip-chums/shared';
import { describe, expect, it } from 'vitest';
import { MemoryAccountStore } from './accounts/memoryStore';
import { GameServer } from './gameServer';
import { FakeClient } from './testUtils';

const time = 1_000_000;
const newServer = () => new GameServer({ now: () => time, store: new MemoryAccountStore() });
const stool = CASINO_FLOOR.seats.find((s) => s.kind === 'stool')!;
const couch = CASINO_FLOOR.seats.find((s) => s.kind === 'couch')!;

function joined(server: GameServer, name = 'Ann'): FakeClient {
  const c = new FakeClient(server).hello(name);
  c.send({ type: 'joinPublic' });
  return c;
}
/** Stand just within reach of a seat (on the room side). */
function nextTo(c: FakeClient, seat: { x: number; z: number; rotY: number }): void {
  c.session.x = seat.x - Math.sin(seat.rotY) * (SEAT_REACH - 0.3);
  c.session.z = seat.z - Math.cos(seat.rotY) * (SEAT_REACH - 0.3);
}

describe('lounge seats', () => {
  it('lets you sit on a stool, tells everyone, and puts you back when you stand', () => {
    const server = newServer();
    const a = joined(server);
    const b = joined(server, 'Bo');
    nextTo(a, stool);
    const spot = { x: a.session.x, z: a.session.z };
    a.send({ type: 'perch', seatId: stool.id });
    expect(b.last('perched')).toEqual({
      type: 'perched',
      playerId: a.session.id,
      seatId: stool.id,
    });
    // Newcomers see it in the snapshot.
    const c = joined(server, 'Cy');
    expect(c.last('lobbyJoined')!.players.find((p) => p.id === a.session.id)!.perch).toBe(stool.id);
    // Moves are ignored while seated.
    a.send({ type: 'move', x: spot.x + 0.2, z: spot.z, rotY: 0, seq: 1 });
    expect(a.session.x).toBe(spot.x);
    a.send({ type: 'stand' });
    expect(b.last('perched')!.seatId).toBeNull();
    expect({ x: a.session.x, z: a.session.z }).toEqual(spot);
  });

  it('refuses a taken seat, a seat out of reach, and a second seat', () => {
    const server = newServer();
    const a = joined(server);
    const b = joined(server, 'Bo');
    a.send({ type: 'perch', seatId: couch.id });
    expect(a.last('error')?.code).toBe('too_far');
    nextTo(a, couch);
    nextTo(b, couch);
    a.send({ type: 'perch', seatId: couch.id });
    b.send({ type: 'perch', seatId: couch.id });
    expect(b.last('error')?.message).toMatch(/Someone/);
    a.send({ type: 'perch', seatId: stool.id });
    expect(a.last('error')?.message).toMatch(/Stand up/);
    a.send({ type: 'perch', seatId: 'nope' });
    expect(a.session.perchId).toBe(couch.id);
  });

  it('won’t seat you at a table while you’re on a stool, but you can order from any stool', () => {
    const server = newServer();
    const a = joined(server);
    // The far end stool: standing next to it is out of the bar’s reach, sitting on it isn’t.
    const end = CASINO_FLOOR.seats.filter((s) => s.kind === 'stool').at(-1)!;
    nextTo(a, end);
    a.send({ type: 'perch', seatId: end.id });
    a.send({ type: 'sit', tableId: 'poker-1' });
    expect(a.last('error')?.message).toMatch(/Stand up/);
    a.send({ type: 'buyDrink', drink: 'beer' });
    expect(a.last('drinkBought')?.drink).toBe('beer');
  });

  it('frees the seat when you leave the casino', () => {
    const server = newServer();
    const a = joined(server);
    const b = joined(server, 'Bo');
    nextTo(a, couch);
    a.send({ type: 'perch', seatId: couch.id });
    a.disconnect();
    nextTo(b, couch);
    b.send({ type: 'perch', seatId: couch.id });
    expect(b.session.perchId).toBe(couch.id);
  });
});
