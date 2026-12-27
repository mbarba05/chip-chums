import { PIER_LADDERS, SWIM_XP_M, inSea, wading } from '@chip-chums/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import type { CarLot } from './cars/carLot';
import { GameServer } from './gameServer';
import { FakeClient } from './testUtils';

let time: number;
let server: GameServer;
let a: FakeClient;
beforeEach(() => {
  time = 1_000_000_000;
  server = new GameServer({ now: () => time, npcs: false });
  a = new FakeClient(server).hello('Ann');
  a.send({ type: 'joinPublic' });
});
const put = (at: { x: number; z: number }) =>
  Object.assign(a.session, { x: at.x, z: at.z, level: 0 });
let seq = 0;
const swim = (dx: number) => {
  time += 500;
  const { x, z } = a.session;
  a.send({ type: 'move', x: x + dx, z, rotY: 0, seq: ++seq });
};

describe('swimming', () => {
  it('builds up endurance, a bit at a time', () => {
    put({ x: -440, z: 60 });
    for (let i = 0; i < 30; i++) swim(i % 20 < 10 ? 2 : -2);
    expect(a.session.x).toBeCloseTo(-420);
    expect(a.session.account.stats.body!.enduranceXp).toBe(Math.floor(60 / SWIM_XP_M));
    // Not on the sand.
    put({ x: -330, z: 60 });
    for (let i = 0; i < 40; i++) swim(i % 2 ? 2 : -2);
    expect(a.session.account.stats.body!.enduranceXp).toBe(1);
  });

  it('starts with a dive off the pier, and ends back up a ladder', () => {
    const { top, foot } = PIER_LADDERS[0]!;
    put({ x: -385, z: 141 });
    a.send({ type: 'pierLadder' });
    expect(a.last('error')?.code).toBe('too_far');
    put(top);
    a.send({ type: 'pierLadder' });
    expect(a.session).toMatchObject(foot);
    expect(a.last('correction')).toMatchObject(foot);
    a.send({ type: 'pierLadder' });
    expect(a.session).toMatchObject(top);
  });

  it('is somewhere the police won’t follow: they wait on the sand', () => {
    const lot = [...(server as unknown as { carLots: Map<string, CarLot> }).carLots.values()][0]!;
    put({ x: -353, z: 100 });
    lot.police.crime(a.session, 'theft');
    const patrols = (
      lot.police as unknown as {
        patrols: Array<{ car: { x: number; z: number }; officer: { x: number; z: number } | null }>;
      }
    ).patrols;
    let ashore = 0;
    let brought = false;
    for (let i = 0; i < 1200; i++) {
      time += 100;
      lot.police.know(a.session);
      server.tick();
      // (Straight to the beach, rather than wait for one to find its way.)
      if (patrols[0] && !brought) {
        brought = true;
        Object.assign(patrols[0].car, { x: -336, z: 100 });
      }
      for (const { officer } of patrols)
        if (officer) {
          expect(wading(officer.x, officer.z)).toBe(false);
          if (officer.x < -341) ashore++;
        }
    }
    expect(inSea(a.session.x, a.session.z)).toBe(true);
    expect(ashore).toBeGreaterThan(10);
  });
});
