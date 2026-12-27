import {
  officerAim,
  CASINO_FLOOR,
  GUNS,
  GUN_STAND,
  START_HEALTH,
  OFFICER_DOWN_MS,
  PUNCH_GAP_MS,
  UP_AGAIN_SAFE_MS,
  FAINT_MS,
  couldHit,
  isIndoors,
  pedestrianPose,
  pedestrians,
  type GunId,
} from '@chip-chums/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { MemoryAccountStore } from './accounts/memoryStore';
import type { CarLot } from './cars/carLot';
import { GameServer } from './gameServer';
import { FakeClient } from './testUtils';

const EAST = Math.PI / 2;
let time: number;
let server: GameServer;
let a: FakeClient;
let b: FakeClient;
beforeEach(() => {
  time = 1_000_000;
  server = new GameServer({ now: () => time, store: new MemoryAccountStore(), npcs: false });
  [a, b] = ['Ann', 'Ben'].map((name) => {
    const c = new FakeClient(server).hello(name);
    c.send({ type: 'joinPublic' });
    return c;
  }) as [FakeClient, FakeClient];
  // Out on Main Street, Ann west of Ben.
  Object.assign(a.session, { x: -10, z: 29.5, level: 0, rotY: EAST });
  Object.assign(b.session, { x: -4, z: 29.5, level: 0 });
});
const lot = (): CarLot =>
  [...(server as unknown as { carLots: Map<string, CarLot> }).carLots.values()][0]!;
const health = (c: FakeClient) => c.session.account.stats.body?.health ?? START_HEALTH;
const stars = (c: FakeClient) => c.received('wanted').at(-1)?.stars ?? 0;
function arm(c: FakeClient, gun: GunId): void {
  c.session.account.stats.guns = [gun];
  c.send({ type: 'drawGun', gun });
}
const fire = (c: FakeClient, id: string, n = 1, yaw = EAST) =>
  c.send({ type: 'shoot', yaw, ends: [[c.session.x + 5, 1.3, c.session.z]], hits: [{ id, n }] });
function run(seconds: number, stop: () => boolean = () => false): boolean {
  for (let t = 0; t < seconds; t += 1 / 15) {
    if (stop()) return true;
    time += 1000 / 15;
    server.tick();
  }
  return stop();
}

describe('punches', () => {
  it('hurt a bit and shove them back, but not too fast or from afar', () => {
    a.send({ type: 'punch', targetId: b.session.id });
    expect(health(b)).toBe(START_HEALTH);
    b.session.x = -9;
    a.send({ type: 'punch', targetId: b.session.id });
    a.send({ type: 'punch', targetId: b.session.id });
    expect(b.received('punched')).toHaveLength(1);
    expect(health(b)).toBeLessThan(START_HEALTH);
    expect(b.session.x).toBeGreaterThan(-8.8);
    time += PUNCH_GAP_MS;
    a.send({ type: 'punch', targetId: b.session.id });
    expect(b.received('punched')).toHaveLength(2);
  });
});

describe('buying guns', () => {
  it('takes the money, at the stand, once', () => {
    const { account } = a.session;
    account.cash = 1000;
    a.send({ type: 'buyGun', gun: 'pistol' });
    expect(account.stats.guns).toBeUndefined();
    Object.assign(a.session, { x: GUN_STAND.x - 2, z: GUN_STAND.z });
    a.send({ type: 'buyGun', gun: 'pistol' });
    a.send({ type: 'buyGun', gun: 'pistol' });
    a.send({ type: 'buyGun', gun: 'shotgun' });
    expect(account.cash).toBe(1000 - GUNS.pistol.price);
    expect(a.last('guns')?.owned).toEqual(['pistol']);
  });
});

describe('guns', () => {
  it('can only be got out if you own one, and everyone sees it', () => {
    a.send({ type: 'drawGun', gun: 'pistol' });
    expect(a.session.gun).toBeNull();
    arm(a, 'pistol');
    expect(b.last('gunDrawn')).toEqual({ type: 'gunDrawn', id: a.session.id, gun: 'pistol' });
  });

  it('hurt who they hit, no faster than they can fire', () => {
    arm(a, 'pistol');
    for (let i = 0; i < 5; i++) fire(a, b.session.id);
    expect(health(b)).toBe(START_HEALTH - GUNS.pistol.damage);
    time += GUNS.pistol.gapMs;
    // One bullet's one bullet, whatever they say.
    fire(a, b.session.id, 7);
    expect(health(b)).toBe(START_HEALTH - 2 * GUNS.pistol.damage);
    expect(b.received('shots')).toHaveLength(2);
  });

  it('do nothing behind you, too far off, through walls or indoors', () => {
    arm(a, 'pistol');
    const miss = () => {
      time += 1000;
      fire(a, b.session.id);
      expect(health(b)).toBe(START_HEALTH);
    };
    b.session.x = -16;
    miss();
    b.session.x = -10 + GUNS.pistol.range + 8;
    miss();
    // In the casino, however near.
    const { bounds } = CASINO_FLOOR;
    const mid = { x: (bounds.minX + bounds.maxX) / 2, z: (bounds.minZ + bounds.maxZ) / 2 };
    const layout = CASINO_FLOOR;
    expect(isIndoors(layout, mid.x, mid.z)).toBe(true);
    Object.assign(a.session, mid);
    Object.assign(b.session, { x: mid.x + 2, z: mid.z });
    miss();
    // Its front wall's in the way, from out in the street.
    const wall = { x: bounds.minX + 4, z: bounds.maxZ };
    const inside = { x: wall.x, z: wall.z - 8 };
    expect(couldHit(layout, 'pistol', { x: wall.x, z: 29.5 }, Math.PI, inside)).toBe(false);
    expect(couldHit(layout, 'pistol', { x: -40, z: 29.5 }, EAST, { x: -10, z: 29.5 })).toBe(true);
  });

  it('knock you out at nothing, and then leave you be for a bit', () => {
    arm(a, 'shotgun');
    for (let i = 0; i < 3; i++) {
      fire(a, b.session.id, 7);
      time += GUNS.shotgun.gapMs;
    }
    expect(b.last('fainted')?.playerId).toBe(b.session.id);
    const after = health(b);
    fire(a, b.session.id, 7);
    time += FAINT_MS + 1000;
    fire(a, b.session.id, 7);
    expect(health(b)).toBe(after);
    time += UP_AGAIN_SAFE_MS;
    fire(a, b.session.id, 1);
    expect(health(b)).toBeLessThan(after);
  });

  it('bring the police, a star at a time and not one a bullet', () => {
    arm(a, 'smg');
    for (let i = 0; i < 5; i++) {
      fire(a, b.session.id);
      time += GUNS.smg.gapMs;
    }
    expect(stars(a)).toBe(1);
  });

  it('knock down townsfolk out walking', () => {
    const p = pedestrians().find((t) => pedestrianPose(t, time / 1000).activity === 'walk')!;
    const at = pedestrianPose(p, time / 1000);
    Object.assign(a.session, { x: at.x - 1, z: at.z });
    arm(a, 'pistol');
    fire(a, p.id);
    expect(b.last('slapped')).toMatchObject({ target: p.id, shot: true });
  });
});

describe('armed police', () => {
  /** Ann wanted this badly, standing in the street. */
  function wanted(crimes: number): void {
    for (let i = 0; i < crimes; i++) lot().police.crime(a.session, 'carjack');
  }

  it('shoot from three stars, and take you in once you drop', () => {
    wanted(3);
    const shot = () => a.received('shots').some((m) => m.by.startsWith('police-'));
    expect(run(60, shot)).toBe(true);
    expect(run(60, () => a.received('busted').length > 0)).toBe(true);
  });

  it('hit you on the move too, if not as often', () => {
    expect(officerAim(8, 0)).toBeGreaterThan(officerAim(8, 9.5));
    expect(officerAim(8, 9.5)).toBeGreaterThan(0.45);
    expect(officerAim(12, 20)).toBeGreaterThanOrEqual(0.3);
    wanted(3);
    const theirs = () => a.received('shots').filter((m) => m.by.startsWith('police-'));
    run(60, () => theirs().length > 0);
    // (Says who at, so everyone sees it go to where they are by then.)
    expect(theirs()[0]!.aimedAt).toMatchObject({ id: a.session.id });
  });

  it('don’t at one star', () => {
    wanted(1);
    run(40, () => a.received('busted').length > 0);
    expect(a.received('shots')).toHaveLength(0);
  });

  it('go down if they’re shot enough, for a while, and it’s a serious crime', () => {
    arm(a, 'shotgun');
    wanted(1);
    // (Out, and we've been told so: word of them only goes out every so often.)
    const told = () => a.last('officers')?.officers.find((o) => lot().police.officerAt(o.id))?.id;
    const found = run(60, () => {
      // (Now and then they drive about without spotting her, and give up.)
      if (!lot().police.stars(a.session.id)) wanted(1);
      return !!told();
    });
    expect(found).toBe(true);
    const id = told()!;
    // Somewhere with a clear shot (they may have got out behind a lamp post).
    const o = lot().police.officerAt(id)!;
    for (let i = 0; i < 16; i++) {
      const turn = (i / 16) * Math.PI * 2;
      const from = { x: o.x - Math.sin(turn) * 4, z: o.z - Math.cos(turn) * 4 };
      if (!couldHit(CASINO_FLOOR, 'shotgun', from, turn, o)) continue;
      Object.assign(a.session, from);
      break;
    }
    const before = stars(a);
    const down = () => a.received('slapped').some((m) => m.target === id);
    for (let i = 0; i < 4 && !down(); i++) {
      const at = lot().police.officerAt(id);
      if (!at) break;
      const yaw = Math.atan2(at.x - a.session.x, at.z - a.session.z);
      a.session.rotY = yaw;
      fire(a, id, 7, yaw);
      time += GUNS.shotgun.gapMs;
    }
    expect(down()).toBe(true);
    expect(a.last('slapped')!.downMs).toBe(OFFICER_DOWN_MS);
    expect(stars(a)).toBeGreaterThan(before);
  });
});
