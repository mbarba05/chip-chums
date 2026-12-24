import { describe, expect, it } from 'vitest';
import {
  BAY_REACH,
  FURNITURE_IDS,
  GARAGE_REACH,
  HOMES_FROM,
  HOME_BAYS,
  HOME_DOOR,
  HOME_GARAGE_DOOR,
  HOME_REACH,
  USE_REACH,
  cantPlace,
  curbSpots,
  doorstep,
  dressedIn,
  furniture,
  homeArea,
  homeOrigin,
  homeSpawn,
  homeUses,
  housePrice,
  layoutProblem,
  newHome,
  outfitOf,
  roomier,
  snapToRoom,
} from './homes';
import { CAR_MODEL_IDS } from './cars';
import { CASINO_FLOOR, HOUSES, type AreaLayout } from './layout';
import { isWalkable, tryMove } from './movement';

/** Everywhere you can walk to in a home from a spot. */
function reached(area: AreaLayout, from: { x: number; z: number }) {
  const step = 0.2;
  const key = (i: number, j: number) => `${i},${j}`;
  const seen = new Map([[key(0, 0), { ...from, level: 0 }]]);
  const queue: Array<[number, number]> = [[0, 0]];
  while (queue.length) {
    const [i, j] = queue.pop()!;
    const at = seen.get(key(i, j))!;
    for (const [di, dj] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const k = key(i + di, j + dj);
      if (seen.has(k)) continue;
      const to = tryMove(area, at, from.x + (i + di) * step, from.z + (j + dj) * step);
      if (!to) continue;
      seen.set(k, to);
      queue.push([i + di, j + dj]);
    }
  }
  return [...seen.values()];
}

describe('homes', () => {
  const cars = CAR_MODEL_IDS.concat(CAR_MODEL_IDS)
    .slice(0, 6)
    .map((model, i) => ({ id: `c${i}`, model, color: '#ffffff' }));

  it('every house has a price, and both its doors can be reached from the street', () => {
    for (const h of HOUSES) {
      expect(housePrice(h)).toBeGreaterThanOrEqual(2500);
      for (const by of ['door', 'garage'] as const) {
        const p = doorstep(h, by);
        let close = false;
        for (let a = 0; a < 16 && !close; a++)
          for (const r of [0, 0.8, 1.6, HOME_REACH - 0.4])
            if (isWalkable(CASINO_FLOOR, p.x + Math.cos(a / 2.5) * r, p.z + Math.sin(a / 2.5) * r))
              close = true;
        expect(close, `${h.id} ${by}`).toBe(true);
      }
    }
  });

  it('every garage has room at the curb for any car, close enough to put it away again', () => {
    for (const h of HOUSES)
      for (const model of CAR_MODEL_IDS) {
        const spots = curbSpots(h, model);
        expect(spots.length, `${h.id} ${model}`).toBeGreaterThan(1);
        const p = spots[0]!;
        const d = Math.hypot(p.x - h.garage.door.x, p.z - h.garage.door.z);
        expect(d, h.id).toBeLessThan(GARAGE_REACH);
      }
  });

  it('stand clear of town, and of each other', () => {
    expect(HOMES_FROM).toBeGreaterThan(500);
    const a = homeArea({ slot: 0, items: [], cars: [] });
    const b = homeArea({ slot: 1, items: [], cars: [] });
    const right = Math.max(a.bounds.maxX, ...a.floors[0]!.regions!.map((r) => r.maxX));
    expect(b.bounds.minX - right).toBeGreaterThan(20);
  });

  it('a new home is laid out right, and you can walk to everything in it, garage and all', () => {
    const home = newHome('house-1');
    expect(layoutProblem(home.items, home.owned)).toBeNull();
    const view = { slot: 3, items: home.items, cars };
    const area = homeArea(view);
    const spots = reached(area, homeSpawn(3, 'door'));
    const near = (p: { x: number; z: number }, reach: number) =>
      spots.some((s) => Math.hypot(s.x - p.x, s.z - p.z) < reach);
    const o = homeOrigin(3);
    for (const u of homeUses(view)) expect(near(u, USE_REACH - 0.3), u.use).toBe(true);
    for (const b of HOME_BAYS)
      expect(near({ x: o.x + b.x, z: o.z + b.z }, BAY_REACH - 0.2), `bay ${b.x}`).toBe(true);
    for (const d of [HOME_DOOR, HOME_GARAGE_DOOR])
      expect(near({ x: o.x + d.x, z: o.z + d.z }, 1)).toBe(true);
    expect(homeUses(view).map((u) => u.use)).toEqual(['sleep', 'dress']);
  });

  it('anything fits against any wall once snapped, and nothing outside, on top or in a doorway', () => {
    for (const item of FURNITURE_IDS)
      for (const turn of [0, 1, 2, 3])
        for (const [x, z] of [
          [-99, -99],
          [99, -99],
          [-99, 99],
        ] as const) {
          const p = snapToRoom({ item, x, z, turn });
          expect(cantPlace(p, []), `${item} ${turn}`).toBeNull();
        }
    const bed = { item: 'bed', x: 0, z: -2, turn: 0 } as const;
    expect(cantPlace({ item: 'chair', x: 0, z: -2, turn: 0 }, [bed])).toMatch(/in the way/);
    expect(cantPlace({ item: 'rug', x: 0, z: -2, turn: 0 }, [bed])).toBeNull();
    expect(cantPlace({ item: 'chair', x: 0, z: HOME_DOOR.z - 0.5, turn: 0 }, [])).toMatch(
      /doorways/,
    );
    expect(cantPlace({ item: 'chair', x: 40, z: 0, turn: 0 }, [])).toMatch(/wall/);
    expect(layoutProblem([bed, { ...bed, x: 3 }], { bed: 1 })).toMatch(/that many/);
  });

  it('a home from the smaller rooms is spread out once, and everything still fits', () => {
    // The old room, packed: things against its walls, by its doorways and side by side.
    const items = [
      { item: 'bed', x: -5.25, z: -3.25, turn: 0 },
      { item: 'lamp', x: -4, z: -4.25, turn: 0 },
      { item: 'wardrobe', x: -2.75, z: -4, turn: 0 },
      { item: 'bookshelf', x: -1, z: -4.25, turn: 0 },
      { item: 'tv', x: 1, z: -4.25, turn: 0 },
      { item: 'plant', x: 2.5, z: -4.25, turn: 0 },
      { item: 'couch', x: 1, z: 1.5, turn: 2 },
      { item: 'plant', x: 0, z: 2.25, turn: 0 },
      { item: 'chair', x: 4, z: 0, turn: 0 },
      { item: 'fridge', x: 5.5, z: 1.5, turn: 0 },
      { item: 'plant', x: 1.5, z: 4.25, turn: 0 },
      { item: 'arcade', x: -5.5, z: 4, turn: 1 },
    ] as const;
    const owned = Object.fromEntries(FURNITURE_IDS.map((id) => [id, 12]));
    const { size: _, ...old } = { ...newHome('house-1'), items: [...items], owned };
    const now = roomier(old);
    expect(layoutProblem(now.items, owned)).toBeNull();
    expect(now.items[0]).toMatchObject({ x: -7.5, z: -5 });
    expect(roomier(now)).toBe(now);
  });

  it('seats sit on their furniture, facing its way', () => {
    const items = [{ item: 'couch', x: 2, z: -2, turn: 1 } as const];
    const area = homeArea({ slot: 0, items, cars: [] });
    expect(area.seats).toHaveLength(furniture('couch').seats!.length);
    const o = homeOrigin(0);
    for (const s of area.seats) {
      expect(s.rotY).toBeCloseTo(Math.PI / 2);
      expect(Math.hypot(s.x - o.x - 2, s.z - o.z + 2)).toBeLessThan(0.7);
    }
  });

  it('changing outfits changes the clothes, not the critter', () => {
    const look = {
      species: 'cat',
      fur: '#ff9f3a',
      outfit: '#3cc6c0',
      hair: 'mohawk',
      hat: 'crown',
    } as unknown as Parameters<typeof outfitOf>[0];
    const plain = dressedIn(look, { outfit: '#ffffff' });
    expect(plain).toEqual({ species: 'cat', fur: '#ff9f3a', outfit: '#ffffff', hair: 'mohawk' });
    expect(dressedIn(plain, outfitOf(look))).toEqual(look);
  });
});
