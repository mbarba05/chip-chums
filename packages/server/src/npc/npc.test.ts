import { CASINO_FLOOR, createRng, roomOf } from '@chip-chums/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameServer } from '../gameServer';
import { LobbyManager } from '../lobbyManager';
import { FakeClient } from '../testUtils';
import { NPC_CASH } from './activities';
import { NPC_SPAWN_GAP_MS, NUDGE_SEAT_MS, targetPopulation } from './director';
import { NUDGE_LINES } from './patron';

let time: number;
let server: GameServer;
const TICK_MS = 1000 / 15;

function setup(capacity?: number): void {
  time = 1_000_000;
  let id = 0;
  const newId = () => `id${++id}`;
  server = new GameServer({
    now: () => time,
    newId,
    npcs: true,
    random: createRng('npc-integration').next,
    lobbies: new LobbyManager({ newId, now: () => time, ...(capacity ? { capacity } : {}) }),
  });
}

function run(ms: number): void {
  for (let t = 0; t < ms; t += TICK_MS) {
    time += TICK_MS;
    server.tick();
  }
}

function human(name: string): FakeClient {
  const c = new FakeClient(server).hello(name);
  c.send({ type: 'joinPublic' });
  return c;
}

beforeEach(() => {
  // The tables shuffle with the system's secure randomness: seed that too, so that every run
  // of these tests plays out the same.
  const { next } = createRng('npc-shuffles');
  vi.spyOn(crypto, 'getRandomValues').mockImplementation((array) => {
    const bytes = new Uint8Array(array!.buffer, array!.byteOffset, array!.byteLength);
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(next() * 256);
    return array;
  });
  setup();
});
afterEach(() => vi.restoreAllMocks());

describe('targetPopulation', () => {
  it('has no NPCs in an empty lobby and fewer as it fills', () => {
    expect(targetPopulation(0)).toBe(0);
    expect(targetPopulation(1)).toBe(12);
    expect(targetPopulation(24)).toBe(3);
  });
});

describe('NPC patrons', () => {
  it('are already there, busy, when the first player arrives (not piling in on top of them)', () => {
    const a = human('Ann');
    run(100);
    const npcs = a.received('playerJoined').filter((m) => m.player.npc);
    expect(npcs).toHaveLength(targetPopulation(1));
    expect(new Set(npcs.map((m) => m.player.name)).size).toBe(npcs.length); // unique names
    const { spawn } = CASINO_FLOOR;
    for (const { player: p } of npcs) {
      // Somewhere in the casino already, nowhere near the player out front.
      expect(Math.hypot(p.x - spawn.x, p.z - spawn.z), p.name).toBeGreaterThan(5);
      expect(roomOf(CASINO_FLOOR, p.x, p.z, p.level), p.name).not.toBeNull();
    }
    // A good few are mid-game or sitting down the moment they appear.
    const busy = npcs.filter(({ player: p }) => p.tableId || p.perch);
    expect(busy.length).toBeGreaterThanOrEqual(3);
  });

  it('come in from the street one at a time when more are wanted later', () => {
    const a = human('Ann');
    run(100);
    const b = human('Ben');
    run(100);
    // Ben makes the lobby want fewer, so nobody new; Ann leaving makes room for one more.
    a.disconnect();
    run(NPC_SPAWN_GAP_MS + 500);
    const late = b.received('playerJoined').filter((m) => m.player.npc);
    expect(late.length).toBeGreaterThanOrEqual(1);
    const { spawn } = CASINO_FLOOR;
    expect(Math.hypot(late[0]!.player.x - spawn.x, late[0]!.player.z - spawn.z)).toBeLessThan(0.01);
  });

  it('never count toward lobby capacity or matchmaking', () => {
    setup(2);
    const a = human('Ann');
    run(NPC_SPAWN_GAP_MS * 8);
    const b = human('Ben');
    expect(b.last('lobbyJoined')!.lobby.id).toBe(a.last('lobbyJoined')!.lobby.id);
  });

  it('play every game sensibly over a long session without breaking the rules', () => {
    const a = human('Ann');
    const lobby = [...server.lobbies.lobbies.values()][0]!;
    let maxNpcShare = 0;
    let longestNpcTurn = 0;
    /** Highest hand number seen at each Hold'em table. */
    const hands = new Map<string, number>();
    /** Inbox messages already counted. */
    let seen = 0;
    let turn = null as { key: string; since: number } | null;
    const npcIds = () =>
      new Set([...lobby.members.values()].filter((m) => m.isNpc).map((m) => m.id));

    for (let t = 0; t < 20 * 60_000; t += TICK_MS) {
      time += TICK_MS;
      server.tick();
      for (const table of lobby.tables.values()) {
        if (table.seats.length > 1) {
          const share = table.seats.filter((s) => s?.isNpc).length / table.seats.length;
          maxNpcShare = Math.max(maxNpcShare, share);
        }
      }
      // How long do NPCs take on their Hold'em turns?
      for (const table of ['poker-1', 'poker-2']) {
        const view = a
          .received('tableState')
          .filter((m) => m.tableId === table)
          .at(-1);
        if (view?.game !== 'holdem' || view.state.phase !== 'playing' || !view.state.toAct)
          continue;
        const id = view.state.toAct;
        if (!npcIds().has(id)) continue;
        // Every action gets a fresh deadline, so (table, deadline) identifies one turn.
        const key = `${table}:${view.state.turnDeadline}`;
        if (turn?.key !== key) turn = { key, since: time };
        longestNpcTurn = Math.max(longestNpcTurn, time - turn.since);
      }
      for (const m of a.inbox.slice(seen)) {
        if (m.type === 'tableState' && m.game === 'holdem' && m.state.phase !== 'waiting')
          hands.set(m.tableId, Math.max(hands.get(m.tableId) ?? 0, m.state.handNumber));
      }
      seen = a.inbox.length;
      // Keep memory flat, dropping the oldest messages (the latest table states matter).
      if (a.inbox.length > 5000) {
        a.inbox.splice(0, a.inbox.length - 1000);
        seen = a.inbox.length;
      }
    }

    expect(maxNpcShare).toBeLessThanOrEqual(0.5);
    expect(longestNpcTurn).toBeLessThan(3500);

    // Hands dealt across both Hold'em tables.
    const handsPlayed = [...hands.values()].reduce((a, b) => a + b, 0);
    expect(handsPlayed).toBeGreaterThan(5);

    const director = server.npcDirectors.get(lobby.id)!;
    const errors = director.patrons.flatMap((p) => p.errors);
    expect(errors.filter((e) => e.code === 'rate_limited' || e.code === 'bad_message')).toEqual([]);
  }, 90_000); // simulates 20 minutes of play (seconds here; the CI runner is several times slower)

  it('fill both floors: drinking at the bar, on the couches, at the TVs and chatting', () => {
    const a = human('Ann');
    const lobby = [...server.lobbies.lobbies.values()][0]!;
    const layout = lobby.layout;
    const used = new Set<string>();
    let watching = 0;
    let maxStoolsByNpcs = 0;
    let maxCouchByNpcs = 0;
    let upstairs = 0;
    const tablesUsed = new Set<string>();
    for (let t = 0; t < 15 * 60_000; t += TICK_MS) {
      time += TICK_MS;
      server.tick();
      const npcs = [...lobby.members.values()].filter((m) => m.isNpc);
      upstairs = Math.max(upstairs, npcs.filter((m) => m.level === 1).length);
      for (const m of npcs) if (m.tableId) tablesUsed.add(m.tableId);
      const perches = npcs.map((m) => m.perchId).filter((p): p is string => !!p);
      expect(new Set(perches).size).toBe(perches.length); // never two on one seat
      for (const p of perches) used.add(p);
      const kind = (k: string) =>
        perches.filter((p) => layout.seats.find((x) => x.id === p)?.kind === k).length;
      maxStoolsByNpcs = Math.max(maxStoolsByNpcs, kind('stool'));
      maxCouchByNpcs = Math.max(maxCouchByNpcs, kind('couch'));
      watching = Math.max(
        watching,
        npcs.filter((m) => layout.watchSpots.some((w) => Math.hypot(w.x - m.x, w.z - m.z) < 0.4))
          .length,
      );
      if (a.inbox.length > 5000) a.inbox.splice(0, a.inbox.length - 1000);
    }
    const stools = layout.seats.filter((x) => x.kind === 'stool').length;
    const couches = layout.seats.filter((x) => x.kind === 'couch').length;
    expect([...used].some((id) => id.startsWith('stool'))).toBe(true);
    expect([...used].some((id) => id.startsWith('couch'))).toBe(true);
    // A seat of each kind is always left for real players.
    expect(maxStoolsByNpcs).toBeLessThanOrEqual(stools - 1);
    expect(maxCouchByNpcs).toBeLessThanOrEqual(couches - 1);
    expect(watching).toBeGreaterThan(0);
    // They take the stairs up to the TV lounge, and find their way through the doorway to
    // the High Roller Room's tables.
    expect(upstairs).toBeGreaterThanOrEqual(3);
    const wing = layout.wings![0]!.bounds;
    const vip = layout.tables
      .filter((t) => t.x >= wing.minX && t.x <= wing.maxX && t.z >= wing.minZ && t.z <= wing.maxZ)
      .map((t) => t.id);
    expect(vip.length).toBeGreaterThan(0);
    expect(vip.some((id) => tablesUsed.has(id))).toBe(true);
    const patrons = server.npcDirectors.get(lobby.id)!.patrons;
    // They paid for drinks with their own cash, and none of them passed out.
    expect(patrons.some((p) => p.session.account.cash < NPC_CASH)).toBe(true);
    expect(patrons.every((p) => p.session.asleepUntil === 0)).toBe(true);
    // Everything they did was accepted by the server.
    expect(patrons.flatMap((p) => p.errors)).toEqual([]);
  }, 30_000);

  it('give up a full table to a real player who nudges them, and keep it free for them', () => {
    const a = human('Ann');
    run(NPC_SPAWN_GAP_MS * 8);
    const lobby = [...server.lobbies.lobbies.values()][0]!;
    const patrons = server.npcDirectors.get(lobby.id)!.patrons;
    const slot = CASINO_FLOOR.tables.find((t) => t.id === 'slots-4')!;
    // Use the NPC already at the machine, or seat an idle one there (white-box: skip the walk).
    let patron = patrons.find((p) => p.seatedAt === slot.id);
    if (!patron) {
      patron = patrons.find((p) => !p.seatedAt && !p.session.perchId)!;
      patron.session.x = slot.x - 1.5;
      patron.session.z = slot.z;
      // (It may have been upstairs, at the wheels or the race book.)
      patron.session.level = 0;
      server.receive(patron.session, JSON.stringify({ type: 'sit', tableId: slot.id }));
    }
    expect(patron.session.tableId, JSON.stringify(patron.errors.at(-1))).toBe(slot.id);

    // Ann walks up to the machine: just standing there doesn't move anyone.
    a.session.x = slot.x - 1.6;
    a.session.z = slot.z;
    run(200);
    expect(patron.session.tableId).toBe(slot.id);
    a.send({ type: 'sit', tableId: slot.id });
    expect(a.last('error')).toMatchObject({ code: 'table_full' });

    // She nudges: the patron says something and gets up at once…
    a.send({ type: 'nudge', tableId: slot.id });
    expect(patron.session.tableId).toBeNull();
    expect(NUDGE_LINES).toContain(a.last('chat')?.text);
    expect(a.session.tableId).toBeNull();
    // …nobody else takes the seat while they shuffle off, and then she's sat down.
    expect(patrons.every((p) => !p.mayTakeSeat(slot))).toBe(true);
    run(NUDGE_SEAT_MS + 100);
    expect(a.session.tableId).toBe(slot.id);
  }, 90_000); // About 5 s here; the CI runner is several times slower.

  it('won’t nudge a real player off a seat', () => {
    const a = human('Ann');
    const b = human('Bo');
    const slot = CASINO_FLOOR.tables.find((t) => t.id === 'slots-4')!;
    for (const c of [a, b]) Object.assign(c.session, { x: slot.x - 1.6, z: slot.z, level: 0 });
    a.send({ type: 'sit', tableId: slot.id });
    b.send({ type: 'nudge', tableId: slot.id });
    expect(b.last('error')).toMatchObject({ code: 'table_full' });
    expect(a.session.tableId).toBe(slot.id);
  });

  it('all go home when the last real player leaves', () => {
    const a = human('Ann');
    run(NPC_SPAWN_GAP_MS * 14);
    expect(server.sessions.size).toBe(1 + targetPopulation(1));
    a.disconnect();
    expect(server.sessions.size).toBe(0);
    expect(server.lobbies.lobbies.size).toBe(0);
    expect(server.npcDirectors.size).toBe(0);
  });
});
