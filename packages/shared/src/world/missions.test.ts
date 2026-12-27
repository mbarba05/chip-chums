import { describe, expect, it } from 'vitest';
import { CAR_MODELS, HOME_CARS, STREET_CARS, carHull, hitsObstacle, onRoad } from './cars';
import { BANK, BANK_VAULT, CASINO_FLOOR, SLICK, SLICK_CRATES } from './layout';
import {
  BOAT_REACH,
  BOAT_SPOTS,
  CAR_DROP,
  CRATE_REACH,
  CRATE_SPOTS,
  PARCEL_REACH,
  PARCEL_STOPS,
  SLICK_TALK,
  VAULT_REACH,
  atVault,
  inBank,
  parcelTime,
} from './missions';
import { isWalkable, landing } from '../index';

describe('where missions take you', () => {
  it('leaves room to stand and talk to Slick, and to work on the vault', () => {
    expect(isWalkable(CASINO_FLOOR, SLICK.x, SLICK.z + SLICK_TALK - 1)).toBe(true);
    expect(isWalkable(CASINO_FLOOR, BANK_VAULT.spot.x, BANK_VAULT.spot.z)).toBe(true);
    expect(atVault(BANK_VAULT.spot)).toBe(true);
    expect(inBank(BANK_VAULT.spot)).toBe(true);
    expect(BANK_VAULT.spot.z).toBeLessThan(BANK_VAULT.front);
    // Not from the counter.
    expect(Math.hypot(BANK.counter.x - BANK_VAULT.spot.x, 1.2)).toBeGreaterThan(VAULT_REACH);
  });

  it('has room at the curb by Slick for the car he ordered', () => {
    for (const model of ['bubble', 'sedan', 'pickup', 'roadster'] as const) {
      const pose = { x: CAR_DROP.x, z: CAR_DROP.z, rotY: Math.PI / 2 };
      const { length } = CAR_MODELS[model];
      expect(onRoad(pose, length), model).toBe(true);
      for (const c of carHull(pose, length)) {
        for (const s of [SLICK, ...SLICK_CRATES])
          expect(Math.hypot(s.x - c.x, s.z - c.z)).toBeGreaterThan(c.r + 0.4);
      }
      for (const parked of [...STREET_CARS, ...HOME_CARS])
        expect(Math.hypot(parked.x - pose.x, parked.z - pose.z)).toBeGreaterThan(9);
    }
  });

  it.each(PARCEL_STOPS.map((s) => [s.name, s] as const))(
    'can be reached on foot and by car: %s',
    (_, stop) => {
      const at = landing(CASINO_FLOOR, stop)!;
      expect(Math.hypot(at.x - stop.x, at.z - stop.z)).toBeLessThan(1.5);
      const reach = PARCEL_REACH - 1;
      const { length } = CAR_MODELS.pickup;
      const road = Array.from({ length: 32 }, (_, i) => (i / 32) * Math.PI * 2).some((a) =>
        [0, Math.PI / 2].some((rotY) =>
          onRoad(
            { x: stop.x + Math.sin(a) * reach, z: stop.z + Math.cos(a) * reach, rotY },
            length,
          ),
        ),
      );
      expect(road).toBe(true);
    },
  );

  it('leaves room to drive up to every crate, and every spot the boat waits at', () => {
    const { length } = CAR_MODELS.pickup;
    for (const [spots, reach] of [
      [CRATE_SPOTS, CRATE_REACH],
      [BOAT_SPOTS, BOAT_REACH],
    ] as const)
      for (const { x, z } of spots)
        for (const dx of [-reach / 2, 0, reach / 2]) {
          const pose = { x: x + dx, z, rotY: Math.PI / 2 };
          // (The boat's are at the water's edge: from the land side.)
          if (spots === BOAT_SPOTS && dx < 0) continue;
          expect(onRoad(pose, length) && !hitsObstacle(pose, length), `${x},${z}`).toBe(true);
        }
  });

  it('gives longer for further', () => {
    const [a, b, c] = [
      { x: 0, z: 0 },
      { x: 50, z: 0 },
      { x: 50, z: 100 },
    ] as const;
    expect(parcelTime(a, b)).toBeGreaterThan(12_000);
    expect(parcelTime(a, c)).toBeGreaterThan(parcelTime(a, b));
  });
});
