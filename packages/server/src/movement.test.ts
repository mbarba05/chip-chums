import { beforeEach, describe, expect, it } from 'vitest';
import { GameServer } from './gameServer';
import { FakeClient } from './testUtils';

let time = 0;
let server: GameServer;
let a: FakeClient;
let b: FakeClient;
let seq = 0;

const move = (c: FakeClient, x: number, z: number, rotY = 0) =>
  c.send({ type: 'move', x, z, rotY, seq: ++seq });

beforeEach(() => {
  time = 1_000_000;
  server = new GameServer({ now: () => time });
  a = new FakeClient(server).hello('Ann');
  b = new FakeClient(server).hello('Ben');
  a.send({ type: 'joinPublic' });
  b.send({ type: 'joinPublic' });
  a.clear();
  b.clear();
});

describe('movement sync', () => {
  it('accepts a normal walking step and broadcasts it on the next tick', () => {
    time += 500;
    move(a, 0, 6, 1.234567); // 3 units in 0.5 s = 6 u/s
    expect(b.received('positions')).toHaveLength(0); // not until the tick
    server.tick();
    expect(b.last('positions')!.players).toEqual([{ id: a.session.id, x: 0, z: 6, rotY: 1.23 }]);
  });

  it('batches many moves into one update per tick', () => {
    for (let i = 1; i <= 5; i++) {
      time += 100;
      move(a, 0, 9 - i * 0.5);
    }
    server.tick();
    expect(b.received('positions')).toHaveLength(1);
    expect(b.last('positions')!.players[0]).toMatchObject({ z: 6.5 });
  });

  it('sends nothing on ticks where nobody moved', () => {
    server.tick();
    server.tick();
    expect(b.received('positions')).toHaveLength(0);
  });

  it('snaps back a teleport / speed hack', () => {
    time += 100;
    move(a, 0, -10); // 19 units in 0.1 s
    expect(a.last('correction')).toEqual({ type: 'correction', seq, x: 0, z: 9 });
    server.tick();
    expect(b.received('positions')).toHaveLength(0);
    expect(a.session.z).toBe(9);
  });

  it('refuses walking into a table', () => {
    // Walk up to the poker table one legal step at a time, then try to step inside it.
    for (const z of [6, 3, 0, -3]) {
      time += 600;
      move(a, 0, z);
    }
    expect(a.received('correction')).toHaveLength(0);
    time += 600;
    move(a, 0, -6.5); // inside the poker table's footprint
    expect(a.last('correction')).toMatchObject({ x: 0, z: -3 });
  });

  it('keeps players inside the walls', () => {
    time += 5000;
    move(a, 30, 0); // a clear stretch of the east wall
    expect(a.session).toMatchObject({ x: 18, z: 0 });
  });

  it('stops broadcasting a player who left', () => {
    time += 500;
    move(a, 0, 6);
    a.send({ type: 'leaveLobby' });
    server.tick();
    expect(b.received('positions')).toHaveLength(0);
  });
});
