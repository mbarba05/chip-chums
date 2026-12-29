import { describe, expect, it } from 'vitest';
import {
  BAY,
  BOATS,
  BOAT_BOOST,
  BOAT_IDS,
  BOARD_REACH,
  MOORINGS,
  boatExits,
  boatFits,
  boatHull,
  boatSpeed,
  fromBoat,
  isBoatId,
  stepBoat,
  washedUp,
  type BoatInput,
  type BoatPose,
  type BoatStep,
} from './boats';
import { CASINO_FLOOR, PIER } from './layout';
import { isWalkable } from './movement';
import { PIER_LADDERS, inSea, onPier } from './sea';

const still = (x: number, z: number, rotY = 0): BoatPose => ({ x, z, rotY, vx: 0, vz: 0 });
const go = { throttle: 1, steer: 0, boost: false };
function sail(from: BoatPose, input: BoatInput, seconds: number, model = BOATS.speedboat) {
  let at: BoatStep = from;
  let hit = 0;
  for (let t = 0; t < seconds; t += 1 / 60) {
    at = stepBoat(at, input, model, 1 / 60);
    hit = Math.max(hit, at.crash ?? 0);
    expect(boatFits(at, model)).toBe(true);
  }
  return { at, hit };
}

describe('the moorings', () => {
  it('are clear of the pier, the ladders and each other, and in reach from the planks', () => {
    for (const m of MOORINGS) {
      const model = BOATS[m.model];
      expect(isBoatId(m.id)).toBe(true);
      expect(boatFits(m, model)).toBe(true);
      const out = Math.sign(m.z - m.edge);
      const beside = { x: m.x, z: m.edge - out * 0.8 };
      expect(isWalkable(CASINO_FLOOR, beside.x, beside.z)).toBe(true);
      expect(fromBoat(beside, m, model)).toBeLessThan(BOARD_REACH);
      for (const { foot } of PIER_LADDERS) expect(fromBoat(foot, m, model)).toBeGreaterThan(2);
      for (const o of MOORINGS)
        if (o !== m)
          for (const c of boatHull(o, BOATS[o.model]))
            expect(fromBoat(c, m, model)).toBeGreaterThan(c.r + 1);
    }
  });

  it('let every boat straight out to sea', () => {
    for (const m of MOORINGS) {
      const { at, hit } = sail(still(m.x, m.z, m.rotY), go, 4, BOATS[m.model]);
      expect(Math.abs(at.z - m.z)).toBeGreaterThan(15);
      expect(hit).toBe(0);
    }
  });
});

describe('sailing', () => {
  it('gets up to speed, faster with a boost, and drifts to a stop', () => {
    for (const id of BOAT_IDS) {
      const model = BOATS[id];
      const from = still(-440, -50);
      expect(boatSpeed(sail(from, go, 6, model).at)).toBeCloseTo(model.maxSpeed, 0);
      const fast = sail(from, { ...go, boost: true }, 6, model).at;
      expect(boatSpeed(fast)).toBeCloseTo(model.maxSpeed * BOAT_BOOST, 0);
      const { at } = sail(fast, { ...go, throttle: 0 }, 12, model);
      expect(Math.abs(boatSpeed(at))).toBeLessThan(0.1);
    }
  });

  it('slides round a corner, then goes the way it points', () => {
    const { at: fast } = sail(still(-440, -50), go, 5);
    const { at } = sail(fast, { ...go, steer: 1 }, 0.6);
    expect(at.rotY).toBeGreaterThan(0.6);
    const way = Math.atan2(at.vx, at.vz);
    expect(way).toBeLessThan(at.rotY - 0.15);
    const { at: after } = sail(at, go, 3);
    expect(Math.atan2(after.vx, after.vz)).toBeCloseTo(after.rotY, 1);
  });

  it('keeps most of its speed through a turn, but not all of it', () => {
    for (const id of BOAT_IDS) {
      const model = BOATS[id];
      const { at: fast } = sail(still(-480, -60), go, 5, model);
      const { at } = sail(fast, { ...go, steer: 1 }, 1, model);
      const { at: straight } = sail(at, go, 0.5, model);
      expect(boatSpeed(straight)).toBeGreaterThan(model.maxSpeed * 0.65);
      expect(boatSpeed(at)).toBeLessThan(model.maxSpeed * 0.995);
    }
  });

  it('turns with the motor running, even at a crawl, but not without it', () => {
    expect(sail(still(-440, 60), { ...go, steer: 1 }, 1).at.rotY).toBeGreaterThan(0.2);
    expect(sail(still(-440, 60), { ...go, throttle: 0, steer: 1 }, 1).at.rotY).toBe(0);
  });

  it('bounces off the pier and the shore, and stops at the edges of the bay', () => {
    const pier = sail(still(-380, 80), go, 5);
    expect(pier.hit).toBeGreaterThan(6);
    expect(pier.at.z).toBeLessThan(PIER.minZ);
    const shore = sail(still(-420, 60, Math.PI / 2), go, 6);
    expect(shore.hit).toBeGreaterThan(6);
    expect(shore.at.x).toBeLessThan(BAY.maxX);
    expect(sail(still(-460, 60, -Math.PI / 2), go, 10).at.x).toBeGreaterThan(BAY.minX);
  });

  it('doesn’t go through another boat, and can always back off one', () => {
    const other = boatHull(still(-440, 90), BOATS.skiff);
    let at: BoatStep = still(-440, 60);
    for (let i = 0; i < 300; i++) at = stepBoat(at, go, BOATS.jetski, 1 / 60, other);
    expect(at.z).toBeLessThan(88);
    let back: BoatStep = { ...at, vx: 0, vz: 0 };
    for (let i = 0; i < 180; i++)
      back = stepBoat(back, { ...go, throttle: -1 }, BOATS.jetski, 1 / 60, other);
    expect(back.z).toBeLessThan(at.z - 3);
  });
});

describe('getting out', () => {
  it('is onto the pier from alongside it', () => {
    for (const m of MOORINGS) {
      const spot = boatExits(m, BOATS[m.model])[0]!;
      expect(onPier(spot.x, spot.z)).toBe(true);
      expect(isWalkable(CASINO_FLOOR, spot.x, spot.z)).toBe(true);
    }
  });

  it('is into the water inside the buoys, and nowhere past them', () => {
    const spots = boatExits(still(-420, 60), BOATS.speedboat);
    expect(spots.length).toBeGreaterThan(0);
    for (const p of spots) expect(inSea(p.x, p.z)).toBe(true);
    expect(boatExits(still(-490, 60), BOATS.speedboat)).toEqual([]);
    expect(boatExits(still(-420, -40), BOATS.speedboat)).toEqual([]);
  });

  it('is onto dry sand, for anyone the police fish out', () => {
    for (let { minZ: z } = BAY; z <= BAY.maxZ; z += 5)
      expect(washedUp(z).some((p) => isWalkable(CASINO_FLOOR, p.x, p.z))).toBe(true);
  });
});
