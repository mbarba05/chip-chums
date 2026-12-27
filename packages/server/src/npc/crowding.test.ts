/** Patrons keep out of each other's way: none standing in, or walking through, another. */
import { createRng } from '@chip-chums/shared';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { GameServer } from '../gameServer';
import { LobbyManager } from '../lobbyManager';
import { FakeClient } from '../testUtils';

const TICK_MS = 1000 / 15;

beforeEach(() => {
  // The tables shuffle with the system's secure randomness: seed that too, so that every run
  // of these tests plays out the same.
  const { next } = createRng('crowding-shuffles-2');
  vi.spyOn(crypto, 'getRandomValues').mockImplementation((array) => {
    const bytes = new Uint8Array(array!.buffer, array!.byteOffset, array!.byteLength);
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(next() * 256);
    return array;
  });
});
afterEach(() => vi.restoreAllMocks());

it('patrons on their feet keep an elbow’s room from each other', () => {
  let near = 0;
  let inside = 0;
  let longest = 0;
  let sat = 0;
  for (const seed of ['crowd-1', 'crowd-2', 'crowd-3']) {
    let time = 1_000_000;
    let id = 0;
    const newId = () => `id${++id}`;
    const server = new GameServer({
      now: () => time,
      newId,
      npcs: true,
      random: createRng(seed).next,
      lobbies: new LobbyManager({ newId, now: () => time }),
    });
    const me = new FakeClient(server).hello('Ann');
    me.send({ type: 'joinPublic' });
    const lobby = [...server.lobbies.lobbies.values()][0]!;
    const since = new Map<string, number>();
    for (let t = 0; t < 6 * 60_000; t += TICK_MS) {
      time += TICK_MS;
      server.tick();
      me.inbox.length = 0;
      const npcs = [...lobby.members.values()].filter((m) => m.isNpc);
      sat += npcs.filter((m) => m.tableId || m.perchId).length / npcs.length;
      const up = npcs.filter((m) => !m.tableId && !m.perchId);
      for (let i = 0; i < up.length; i++)
        for (let j = i + 1; j < up.length; j++) {
          const [a, b] = [up[i]!, up[j]!];
          const key = `${a.id} ${b.id}`;
          const d = a.level === b.level ? Math.hypot(a.x - b.x, a.z - b.z) : Infinity;
          if (d < 2) near++;
          if (d >= 0.7) {
            since.delete(key);
            continue;
          }
          inside++;
          if (!since.has(key)) since.set(key, time);
          longest = Math.max(longest, time - since.get(key)!);
        }
    }
  }
  if (process.env.SHOW) console.log({ near, inside, longest, sat: sat / 3 / 5400 });
  expect(near).toBeGreaterThan(100); // they do come close
  expect(inside / near).toBeLessThan(0.02);
  expect(longest).toBeLessThan(1500); // and never stay on top of each other
  expect(sat / 3 / 5400).toBeGreaterThan(0.3); // still getting to the tables and the bar
}, 60_000);

it('patrons get up and down the stairs, and don’t give up beside them', () => {
  let time = 1_000_000;
  let id = 0;
  const newId = () => `id${++id}`;
  const server = new GameServer({
    now: () => time,
    newId,
    npcs: true,
    random: createRng('stairs').next,
    lobbies: new LobbyManager({ newId, now: () => time }),
  });
  const me = new FakeClient(server).hello('Ann');
  me.send({ type: 'joinPublic' });
  const lobby = [...server.lobbies.lobbies.values()][0]!;
  const [stairs] = lobby.layout.stairs;
  const beside = (s: { x: number; z: number }) =>
    s.x > stairs!.minX - 1.5 &&
    s.x < stairs!.maxX + 1.5 &&
    s.z > stairs!.minZ - 1 &&
    s.z < stairs!.maxZ + 1;
  const before = new Map<string, { level: number; kind: string }>();
  let climbs = 0;
  let gaveUp = 0;
  for (let t = 0; t < 15 * 60_000; t += TICK_MS) {
    time += TICK_MS;
    server.tick();
    me.inbox.length = 0;
    for (const { session, state } of server.npcDirectors.get(lobby.id)!.patrons) {
      const was = before.get(session.id);
      if (was && was.level !== session.level) climbs++;
      if (was?.kind === 'walking' && state.kind === 'idle' && beside(session)) gaveUp++;
      before.set(session.id, { level: session.level, kind: state.kind });
    }
  }
  if (process.env.SHOW) console.log({ climbs, gaveUp });
  expect(climbs).toBeGreaterThan(12);
  // (Now and then one's walk really does end there.)
  expect(gaveUp).toBeLessThan(climbs / 6);
}, 60_000);
