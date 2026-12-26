import {
  HOMES_FROM,
  HOUSES,
  MOD_MAX_BALANCE,
  MOD_PLACES,
  MOD_PLACE_IDS,
  MOD_SPEED,
  hourAt,
  isWalkable,
  CASINO_FLOOR,
} from '@chip-chums/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { GameServer } from './gameServer';
import { modAccounts } from './mods';
import { FakeClient } from './testUtils';

let time: number;
let mods: Set<string>;
let server: GameServer;

beforeEach(() => {
  time = 1_000_000;
  mods = new Set();
  server = new GameServer({ now: () => time, mods });
});

function player(name: string, mod: boolean): FakeClient {
  const c = new FakeClient(server).hello(name);
  if (mod) mods.add(c.session.account.id!);
  c.send({ type: 'joinPublic' });
  return c;
}
const mod = (c: FakeClient, command: object) => c.send({ type: 'mod', command });

describe('the mod menu', () => {
  it('is refused, and never mentioned, to everyone else', () => {
    const a = player('Ann', false);
    const { chips, cash, x, z } = a.session;
    for (const command of [
      { op: 'give', cash: 1000, chips: 1000 },
      { op: 'go', place: 'bar' },
      { op: 'switch', speed: true, sturdy: true },
      { op: 'fixMe' },
      { op: 'restJobs' },
      { op: 'sky', hour: 3, weather: 'storm' },
    ]) {
      a.clear();
      mod(a, command);
      expect(a.last('error')?.code).toBe('illegal_action');
    }
    expect(a.session).toMatchObject({ chips, cash, x, z, modSpeed: false, modSturdy: false });
    expect(a.received('modMenu')).toEqual([]);
  });

  it('changes the time and weather for the whole lobby, and whoever joins later', () => {
    const a = player('Ann', true);
    const b = player('Bob', false);
    expect(b.last('sky')).toMatchObject({ shift: 0, weather: null });
    mod(a, { op: 'sky', hour: 22 });
    mod(a, { op: 'sky', weather: 'storm' });
    const { shift, weather } = b.last('sky')!;
    expect(hourAt(time, { shift, weather })).toBeCloseTo(22);
    expect(weather).toBe('storm');
    expect(player('Cat', false).last('sky')).toMatchObject({ shift, weather });
    mod(a, { op: 'sky', weather: 'auto' });
    expect(b.last('sky')).toMatchObject({ shift, weather: null });
    mod(a, { op: 'sky', hour: 24 });
    expect(a.last('error')?.code).toBe('bad_message');
  });

  it('goes by account, not by name', () => {
    player('Marquez', true);
    const fake = player('Marquez', false);
    mod(fake, { op: 'give', cash: 1000 });
    expect(fake.last('error')?.code).toBe('illegal_action');
  });

  it('gives cash and chips, up to a limit, and logs it', () => {
    const a = player('Ann', true);
    expect(a.last('modMenu')).toMatchObject({ speed: false, sturdy: false });
    const { chips, cash } = a.session;
    mod(a, { op: 'give', cash: 10_000 });
    mod(a, { op: 'give', chips: 5 });
    expect(a.last('wallet')).toMatchObject({ chips: chips + 5, cash: cash + 10_000 });
    expect(server.accounts.store.ledger(a.session.account.id!).at(-1)).toMatchObject({
      kind: 'mod',
      chipsDelta: 5,
    });
    a.session.account.cash = MOD_MAX_BALANCE - 1;
    mod(a, { op: 'give', cash: 1000 });
    expect(a.session.cash).toBe(MOD_MAX_BALANCE);
    mod(a, { op: 'give', cash: -5 });
    expect(a.last('error')?.code).toBe('bad_message');
  });

  it('goes to every place, onto ground you can stand on', () => {
    const a = player('Ann', true);
    for (const place of MOD_PLACE_IDS) {
      mod(a, { op: 'go', place });
      const { x, z, level } = a.session;
      const at = MOD_PLACES[place];
      expect(Math.hypot(x - at.x, z - at.z), place).toBeLessThan(6.1);
      expect(level, place).toBe(at.level);
      expect(isWalkable(CASINO_FLOOR, x, z, level), place).toBe(true);
      expect(a.last('modMoved')).toMatchObject({ x, z, level });
    }
    expect(a.received('error')).toEqual([]);
  });

  it('goes home once you have one, and out of it again', () => {
    const a = player('Ann', true);
    mod(a, { op: 'go', place: 'home' });
    expect(a.last('error')).toBeDefined();
    mod(a, { op: 'give', cash: 10_000 });
    mod(a, { op: 'go', place: 'forsale' });
    a.send({ type: 'homeBuy', houseId: HOUSES[0]!.id });
    expect(a.session.account.home?.houseId).toBe(HOUSES[0]!.id);
    mod(a, { op: 'go', place: 'bar' });
    mod(a, { op: 'go', place: 'home' });
    a.send({ type: 'homeEnter', ownerId: a.session.id, by: 'door' });
    expect(a.session.x).toBeGreaterThan(HOMES_FROM);
    mod(a, { op: 'go', place: 'bar' });
    expect(a.session.homeOf).toBeNull();
    expect(a.last('homeLeft')).toBeDefined();
    expect(a.session.x).toBeLessThan(HOMES_FROM);
  });

  it('won’t move you off a seat', () => {
    const a = player('Ann', true);
    a.session.perchId = 'stool-1';
    mod(a, { op: 'go', place: 'gym' });
    expect(a.last('error')?.message).toMatch(/Stand up/);
  });

  it('lets you run faster than anyone else may, only while it’s on', () => {
    const a = player('Ann', true);
    const from = CASINO_FLOOR.spawn; // out on the street
    const dash = () => {
      a.session.x = from.x;
      a.session.z = from.z;
      time += 200;
      a.session.lastMoveAt = time - 200;
      a.send({ type: 'move', x: from.x + 4, z: from.z, rotY: 0, seq: 1 });
      return a.session.x - from.x;
    };
    expect(11 * 0.2 + 0.35).toBeLessThan(4);
    expect(11 * 0.2 * MOD_SPEED).toBeGreaterThan(4);
    expect(dash()).toBe(0);
    mod(a, { op: 'switch', speed: true });
    expect(a.last('modMenu')).toMatchObject({ speed: true });
    expect(dash()).toBeCloseTo(4);
    mod(a, { op: 'switch', speed: false });
    expect(dash()).toBe(0);
  });
});

it('reads the list of mods from its setting', () => {
  expect([...modAccounts(' a-1, b-2 ,,')]).toEqual(['a-1', 'b-2']);
  expect(modAccounts(undefined).size).toBe(0);
  expect(modAccounts('').size).toBe(0);
});
