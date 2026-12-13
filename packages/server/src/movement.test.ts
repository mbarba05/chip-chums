import { SPRINT_SPEED } from '@chip-chums/shared';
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
  // Players spawn out on the street; these tests start indoors, in front of the poker table.
  for (const c of [a, b]) Object.assign(c.session, { x: 0, z: 9 });
  a.clear();
  b.clear();
});

describe('movement sync', () => {
  it('accepts a normal walking step and broadcasts it on the next tick', () => {
    time += 500;
    move(a, 0, 6, 1.234567); // 3 units in 0.5 s = 6 u/s
    expect(b.received('positions')).toHaveLength(0); // not until the tick
    server.tick();
    expect(b.last('positions')!.players).toEqual([
      { id: a.session.id, x: 0, z: 6, rotY: 1.23, level: 0 },
    ]);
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

  it('lets players sprint (Shift), but not go faster than that', () => {
    time += 500;
    move(a, 0, 9 - SPRINT_SPEED * 0.5); // half a second of sprinting
    expect(a.received('correction')).toHaveLength(0);
    time += 500;
    move(a, 0, a.session.z - 13 * 0.5); // 13 u/s: too fast
    expect(a.received('correction')).toHaveLength(1);
  });

  it('snaps back a teleport / speed hack', () => {
    time += 100;
    move(a, 0, -10); // 19 units in 0.1 s
    expect(a.last('correction')).toEqual({ type: 'correction', seq, x: 0, z: 9, level: 0 });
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
    Object.assign(a.session, { x: -15, z: -2.5 });
    // Through the west wall, beside the food court's door: refused, not walked through.
    move(a, -30, -2.5);
    expect(a.session).toMatchObject({ x: -15, z: -2.5 });
    expect(a.last('correction')).toMatchObject({ x: -15, z: -2.5 });
  });

  it('stops broadcasting a player who left', () => {
    time += 500;
    move(a, 0, 6);
    a.send({ type: 'leaveLobby' });
    server.tick();
    expect(b.received('positions')).toHaveLength(0);
  });
});

describe('upstairs', () => {
  /** Walk a path in legal steps (0.4 units every 100 ms). */
  function walk(c: FakeClient, path: Array<[number, number]>): void {
    let { x, z } = c.session;
    for (const [tx, tz] of path) {
      while (Math.hypot(tx - x, tz - z) > 1e-6) {
        const d = Math.hypot(tx - x, tz - z);
        const s = Math.min(0.4, d);
        x += ((tx - x) / d) * s;
        z += ((tz - z) / d) * s;
        time += 100;
        move(c, x, z);
      }
    }
  }
  const upstairs: Array<[number, number]> = [
    [0, 1],
    [-5, 1],
    [-5, -12.7],
    [8, -12.7],
    [8, -9],
  ];

  it('climbs the stairs to the upper floor, and everyone sees which floor', () => {
    walk(a, upstairs);
    expect(a.received('correction')).toHaveLength(0);
    expect(a.session.level).toBe(1);
    server.tick();
    expect(b.last('positions')!.players[0]).toMatchObject({ level: 1 });
    // Someone joining now gets it in the snapshot.
    const c = new FakeClient(server).hello('Cal');
    c.send({ type: 'joinPublic' });
    const me = c.last('lobbyJoined')!.players.find((p) => p.id === a.session.id)!;
    expect(me.level).toBe(1);
  });

  it('refuses climbing the side of the stairs', () => {
    walk(a, [
      [0, 0],
      [0, -11],
    ]);
    time += 100;
    move(a, 0, -11.6); // through the railing
    expect(a.last('correction')).toMatchObject({ x: 0, z: -11, level: 0 });
  });

  it('only lets you use tables and counters on your own floor', () => {
    // Upstairs, right above Friendly Hold'em: it's out of reach.
    walk(a, [...upstairs, [0, -3.5]]);
    expect(a.session.level).toBe(1);
    a.send({ type: 'sit', tableId: 'poker-1' });
    expect(a.session.tableId).toBeNull();
    // So is the cashier, even standing right above it.
    walk(a, [[11, -10.2]]);
    a.send({ type: 'exchange', direction: 'buyChips', amount: 10 });
    expect(a.last('error')).toMatchObject({ code: 'too_far' });
  });

  it('starts a returning player on the ground floor', () => {
    walk(a, upstairs);
    a.send({ type: 'leaveLobby' });
    a.send({ type: 'joinPublic' });
    expect(a.session.level).toBe(0);
  });
});

describe('jumping', () => {
  it('shows everyone else the jump, at most every 600 ms, and not while seated', () => {
    a.send({ type: 'jump' });
    expect(b.last('jumped')).toEqual({ type: 'jumped', playerId: a.session.id });
    expect(a.received('jumped')).toHaveLength(0);
    b.clear();
    time += 200;
    a.send({ type: 'jump' });
    expect(b.received('jumped')).toHaveLength(0);
    time += 600;
    a.send({ type: 'jump' });
    expect(b.received('jumped')).toHaveLength(1);
  });
});
