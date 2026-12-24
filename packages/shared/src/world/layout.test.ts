import { SPEEDWAY } from './speedway';
import { describe, expect, it } from 'vitest';
import {
  CASINO_FLOOR,
  FOUNTAIN,
  HOUSES,
  MAPLE_LANE,
  PARK,
  POND,
  ROAD,
  STOREFRONT_Z,
  TOWN_EDGE,
  extentOfLevel,
  SEAT_REACH,
  clampToBounds,
  dealerSpot,
  localPoint,
  isIndoors,
  levelOf,
  roomOf,
  openingsIn,
  type TableLayout,
} from './layout';
import { CHIP_DOWNS } from './downs';
import { localSeats } from './seats';
import { isWalkable, stepMovement } from './movement';

describe('CASINO_FLOOR layout', () => {
  it('has unique table ids', () => {
    const ids = CASINO_FLOOR.tables.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('places every table inside a room (the main room or a wing), or out at the track', () => {
    for (const t of CASINO_FLOOR.tables) {
      if (t.id === 'horses-2') continue;
      expect(roomOf(CASINO_FLOOR, t.x, t.z), t.id).not.toBeNull();
    }
  });

  it('puts the Track Window at Chip Downs, by the path in, with room to sit at it', () => {
    const t = CASINO_FLOOR.tables.find((x) => x.id === 'horses-2')!;
    expect(t.game).toBe('horses');
    expect(t.x).toBeGreaterThan(CHIP_DOWNS.minX);
    expect(t.x).toBeLessThan(CHIP_DOWNS.maxX);
    expect(t.z).toBeGreaterThan(CHIP_DOWNS.minZ);
    expect(t.z).toBeLessThan(CHIP_DOWNS.maxZ);
    // There's room to walk up behind every seat, and they're in reach of the counter.
    for (const s of localSeats('horses', t.seats)) {
      const p = localPoint(t, s.x, s.z);
      expect(isWalkable(CASINO_FLOOR, p.x, p.z + 0.8), `${p.x}, ${p.z}`).toBe(true);
      expect(Math.hypot(p.x - t.x, p.z - t.z)).toBeLessThan(t.interactRadius);
    }
  });

  it('has a balcony off the Games Floor, through doors in the front wall', () => {
    const balcony = CASINO_FLOOR.floors[1]!.balcony!;
    const door = balcony.doors[0]!;
    const inside = { x: door.x, z: CASINO_FLOOR.bounds.maxZ - 0.5 };
    const out = { x: door.x, z: balcony.minZ + 1 };
    expect(isWalkable(CASINO_FLOOR, out.x, out.z, 1)).toBe(true);
    expect(roomOf(CASINO_FLOOR, out.x, out.z, 1)).toBe('balcony');
    // The same spot downstairs is the sidewalk, not a room.
    expect(roomOf(CASINO_FLOOR, out.x, out.z)).toBeNull();
    // Out through a door...
    let at = { ...inside, level: 1 };
    for (let i = 0; i < 40; i++) at = stepMovement(CASINO_FLOOR, at.x, at.z, 0, 0.1, 1);
    expect(at.z).toBeGreaterThan(balcony.minZ);
    // ...but not through the wall beside the sign.
    let wall = { x: 0, z: inside.z, level: 1 };
    for (let i = 0; i < 40; i++) wall = stepMovement(CASINO_FLOOR, wall.x, wall.z, 0, 0.1, 1);
    expect(wall.z).toBeLessThanOrEqual(CASINO_FLOOR.bounds.maxZ);
    // And no stepping off the far edge.
    expect(isWalkable(CASINO_FLOOR, out.x, balcony.maxZ + 0.5, 1)).toBe(false);
  });

  it('opens the Games Floor over the main floor, with nothing upstairs in the opening', () => {
    const [atrium] = openingsIn(CASINO_FLOOR, 1);
    expect(atrium).toBeDefined();
    const mid = { x: (atrium!.minX + atrium!.maxX) / 2, z: (atrium!.minZ + atrium!.maxZ) / 2 };
    expect(isWalkable(CASINO_FLOOR, mid.x, mid.z, 1)).toBe(false);
    expect(isWalkable(CASINO_FLOOR, mid.x, mid.z + 3.5, 0)).toBe(true); // the main floor below
    const inside = (p: { x: number; z: number }) =>
      p.x > atrium!.minX - 0.5 &&
      p.x < atrium!.maxX + 0.5 &&
      p.z > atrium!.minZ - 0.5 &&
      p.z < atrium!.maxZ + 0.5;
    const upstairs = [
      ...CASINO_FLOOR.tables,
      ...CASINO_FLOOR.seats,
      ...CASINO_FLOOR.watchSpots,
      ...CASINO_FLOOR.obstacles,
      ...CASINO_FLOOR.tvs,
    ].filter((t) => t.level === 1);
    for (const t of upstairs) expect(inside(t), JSON.stringify(t)).toBe(false);
    // The stairwell isn't an opening to look through.
    expect(openingsIn(CASINO_FLOOR, 1)).toHaveLength(1);
  });

  it('spawns players across the street, facing the front doors', () => {
    const { x, z, rotY } = CASINO_FLOOR.spawn;
    expect(roomOf(CASINO_FLOOR, x, z)).toBeNull();
    expect(isWalkable(CASINO_FLOOR, x, z)).toBe(true);
    const door = CASINO_FLOOR.frontDoor!;
    expect(Math.abs(x - door.x)).toBeLessThan(door.width / 2);
    expect(z).toBeGreaterThan((ROAD.minZ + ROAD.maxZ) / 2); // the far side of the street
    // The camera, at its usual distance behind, stays out of the shops across the street.
    expect(z + 9 * Math.cos(0.45)).toBeLessThan(STOREFRONT_Z - 0.5);
    expect(Math.cos(rotY)).toBeCloseTo(-1); // facing -z, toward the building
  });

  it('spawns players in open space', () => {
    const { x, z } = CASINO_FLOOR.spawn;
    for (const o of CASINO_FLOOR.obstacles)
      expect(Math.hypot(x - o.x, z - o.z)).toBeGreaterThan(o.r);
  });

  it('gives every table a name and sensible stakes', () => {
    for (const t of CASINO_FLOOR.tables) {
      expect(t.name.length).toBeGreaterThan(0);
      expect(Number.isInteger(t.stakes.minBet)).toBe(true);
      expect(t.stakes.minBet).toBeGreaterThan(0);
      expect(t.stakes.maxBet).toBeGreaterThan(t.stakes.minBet);
    }
  });

  it('offers friendly and high-limit versions of the card games', () => {
    for (const game of ['holdem', 'blackjack'] as const) {
      const mins = CASINO_FLOOR.tables.filter((t) => t.game === game).map((t) => t.stakes.minBet);
      expect(Math.max(...mins)).toBeGreaterThan(Math.min(...mins));
    }
  });

  it('keeps separate tables from overlapping', () => {
    const o = CASINO_FLOOR.obstacles;
    for (let i = 0; i < o.length; i++) {
      for (let j = i + 1; j < o.length; j++) {
        if (levelOf(o[i]!) !== levelOf(o[j]!)) continue; // different floors
        const d = Math.hypot(o[i]!.x - o[j]!.x, o[i]!.z - o[j]!.z);
        const partsOfOneTable = d < 3; // e.g. the two circles of an oval poker table
        if (!partsOfOneTable) expect(d).toBeGreaterThan(o[i]!.r + o[j]!.r);
      }
    }
  });

  it('has a table of every game', () => {
    expect(new Set(CASINO_FLOOR.tables.map((t) => t.game))).toEqual(
      new Set(['holdem', 'blackjack', 'roulette', 'slots', 'craps', 'wheel', 'horses', 'plinko']),
    );
  });
});

describe('clampToBounds', () => {
  it('keeps points inside the walls', () => {
    // Past the left-hand wall is the Food Court; past the right-hand one, the High Roller Room.
    expect(clampToBounds(CASINO_FLOOR, -30, -15)).toEqual({ x: -30, z: -14 });
    expect(clampToBounds(CASINO_FLOOR, -50, -15)).toEqual({ x: -46, z: -14 });
    expect(clampToBounds(CASINO_FLOOR, 45, -15)).toEqual({ x: 40, z: -14 });
    // A long way behind the casino is Chip Downs.
    expect(clampToBounds(CASINO_FLOOR, -30, -100)).toEqual({ x: -30, z: CHIP_DOWNS.minZ });
    expect(clampToBounds(CASINO_FLOOR, 1, 2)).toEqual({ x: 1, z: 2 });
  });
});

describe('lounge seats, TVs and watch spots', () => {
  const area = CASINO_FLOOR;
  /** Open floor within reach of a point (sampled on a ring). */
  const reachable = (x: number, z: number, level: number) =>
    Array.from({ length: 32 }, (_, i) => (i / 32) * Math.PI * 2).some((a) =>
      isWalkable(
        area,
        x + Math.cos(a) * (SEAT_REACH - 0.4),
        z + Math.sin(a) * (SEAT_REACH - 0.4),
        level,
      ),
    );

  it('has unique seat ids, and every seat can be reached from open floor', () => {
    expect(new Set(area.seats.map((s) => s.id)).size).toBe(area.seats.length);
    for (const s of area.seats) expect(reachable(s.x, s.z, levelOf(s)), s.id).toBe(true);
  });

  it('puts the bar stools in front of the bar counter, facing it', () => {
    const bar = area.stations.find((s) => s.kind === 'bar')!;
    const stools = area.seats.filter((s) => s.kind === 'stool');
    expect(stools).toHaveLength(4);
    for (const s of stools) {
      // Facing the counter means facing the bar's center line.
      const toward = { x: bar.x - s.x, z: bar.z - s.z };
      const facing = { x: Math.sin(s.rotY), z: Math.cos(s.rotY) };
      expect(toward.x * facing.x + toward.z * facing.z).toBeGreaterThan(0);
      expect(Math.hypot(s.x - bar.x, s.z - bar.z)).toBeLessThan(bar.interactRadius);
    }
  });

  it('keeps watch spots on open floor, near a TV they face', () => {
    for (const w of area.watchSpots) {
      expect(isWalkable(area, w.x, w.z, levelOf(w)), `${w.x},${w.z}`).toBe(true);
      const tv = area.tvs.find((t) => t.id === w.tvId)!;
      expect(levelOf(tv)).toBe(levelOf(w));
      const toward = { x: tv.x - w.x, z: tv.z - w.z };
      const facing = { x: Math.sin(w.rotY), z: Math.cos(w.rotY) };
      expect(toward.x * facing.x + toward.z * facing.z).toBeGreaterThan(0);
    }
  });

  it('hangs every TV on a wall, screen facing into the room', () => {
    const { minX, maxX, minZ } = area.bounds;
    for (const tv of area.tvs) {
      const onWall = tv.z < minZ - 0.4 || tv.x < minX - 0.4 || tv.x > maxX + 0.4;
      expect(onWall, tv.id).toBe(true);
      const facing = { x: Math.sin(tv.rotY), z: Math.cos(tv.rotY) };
      expect(facing.x * -tv.x + facing.z * -tv.z, tv.id).toBeGreaterThan(0); // toward the center
    }
  });

  it('turns a point in a station’s own space into area coordinates', () => {
    expect(localPoint({ x: 1, z: 2, rotY: 0 }, 3, 4)).toEqual({ x: 4, z: 6 });
    const p = localPoint({ x: 0, z: 0, rotY: Math.PI / 2 }, 0, 1);
    expect(p.x).toBeCloseTo(1);
    expect(p.z).toBeCloseTo(0);
  });
});

describe('floors and stairs', () => {
  const area = CASINO_FLOOR;
  const stairs = area.stairs[0]!;
  const onStairs = (x: number, z: number) =>
    x >= stairs.minX && x <= stairs.maxX && z >= stairs.minZ && z <= stairs.maxZ;

  it('lists every floor something stands on', () => {
    const levels = new Set(area.floors.map((f) => f.level));
    for (const thing of [
      ...area.tables,
      ...area.stations,
      ...area.seats,
      ...area.tvs,
      ...area.watchSpots,
    ])
      expect(levels.has(levelOf(thing))).toBe(true);
    expect(levels.has(stairs.from) && levels.has(stairs.to)).toBe(true);
  });

  it('keeps tables, seats and spots off the stairs on every floor', () => {
    for (const t of [...area.tables, ...area.seats, ...area.watchSpots])
      expect(onStairs(t.x, t.z), 'id' in t ? t.id : `${t.x},${t.z}`).toBe(false);
    for (const o of area.obstacles)
      expect(
        Math.max(stairs.minX - o.x, 0, o.x - stairs.maxX) +
          Math.max(stairs.minZ - o.z, 0, o.z - stairs.maxZ),
      ).toBeGreaterThan(o.r * 0.5);
  });

  it('has open floor at both ends of the stairs', () => {
    const midZ = (stairs.minZ + stairs.maxZ) / 2;
    expect(isWalkable(area, stairs.minX - 0.5, midZ, stairs.from)).toBe(true);
    expect(isWalkable(area, stairs.maxX + 0.5, midZ, stairs.to)).toBe(true);
  });
});

describe('dealers', () => {
  it('puts a dealer behind every table (not the slot machines, wheels or plinko boards), facing the seats', () => {
    for (const t of CASINO_FLOOR.tables) {
      const spot = dealerSpot(t);
      if (t.game === 'slots' || t.game === 'wheel' || t.game === 'plinko') {
        expect(spot).toBeNull();
        continue;
      }
      expect(spot, t.id).not.toBeNull();
      // Solid: nobody can stand where the dealer is, on the table's floor.
      expect(isWalkable(CASINO_FLOOR, spot!.x, spot!.z, levelOf(t)), t.id).toBe(false);
      // Close to the table, on the side away from the players.
      expect(Math.hypot(spot!.x - t.x, spot!.z - t.z)).toBeLessThan(2.6);
      const facing = { x: Math.sin(spot!.rotY), z: Math.cos(spot!.rotY) };
      expect(facing.x * (t.x - spot!.x) + facing.z * (t.z - spot!.z), t.id).toBeGreaterThan(0);
    }
  });
});

describe('table tops', () => {
  /**
   * Points on each table's surface, in its own space (matching the client's
   * models): Hold'em's oval, blackjack's half-oval, roulette's long box.
   */
  function surface(t: TableLayout): Array<[number, number]> {
    const points: Array<[number, number]> = [];
    for (let i = -10; i <= 10; i++)
      for (let j = -10; j <= 10; j++) {
        const [u, v] = [i / 10, j / 10];
        if (t.game === 'holdem' && u * u + v * v <= 1) points.push([u * 2.5, v * 1.55]);
        if (t.game === 'blackjack' && u * u + v * v <= 1 && v >= 0)
          points.push([u * 2.4, -0.6 + v * 2.35]);
        if (t.game === 'roulette') points.push([u * 2.4, v * 1.3]);
      }
    return points;
  }

  it('leaves no spot on any table where a critter could stand', () => {
    for (const t of CASINO_FLOOR.tables)
      for (const [lx, lz] of surface(t)) {
        const p = localPoint(t, lx, lz);
        expect(isWalkable(CASINO_FLOOR, p.x, p.z, levelOf(t)), `${t.id} ${lx},${lz}`).toBe(false);
      }
  });
});

describe('the High Roller Room', () => {
  const area = CASINO_FLOOR;
  const wing = area.wings![0]!;

  it('puts the VIP tables and jackpot slots in the wing, on the ground floor', () => {
    const inWing = area.tables.filter((t) => roomOf(area, t.x, t.z) === wing.id);
    expect(inWing.map((t) => t.id).sort()).toEqual(
      ['blackjack-3', 'poker-3', 'roulette-2', 'slots-5', 'slots-6', 'slots-7', 'slots-8'].sort(),
    );
    for (const t of inWing) expect(levelOf(t)).toBe(0);
  });

  it('leaves the doorway open on both sides', () => {
    for (let x = area.bounds.maxX - 1; x <= wing.bounds.minX + 1; x += 0.25)
      expect(isWalkable(area, x, wing.door.z), `x=${x}`).toBe(true);
  });

  it('is indoors', () => {
    expect(isIndoors(area, 30, -5)).toBe(true);
    expect(isIndoors(area, 30, 12)).toBe(false); // the lawn in front of it
  });
});

describe('the town', () => {
  const area = CASINO_FLOOR;
  it('lets you walk down Main Street, up Maple Lane and into Chip Park', () => {
    for (const [x, z] of [
      [-90, 26], // Main Street, west
      [90, 26], // and east
      [MAPLE_LANE.x, 90], // up Maple Lane
      [76, 40], // through the park gate
      [70, 60], // on the lawn
    ] as const)
      expect(isWalkable(area, x, z), `${x},${z}`).toBe(true);
  });

  it('keeps you out of houses, the fountain, the pond and past the road closures', () => {
    for (const house of HOUSES) expect(isWalkable(area, house.x, house.z)).toBe(false);
    expect(isWalkable(area, FOUNTAIN.x, FOUNTAIN.z)).toBe(false);
    expect(isWalkable(area, POND.x, POND.z)).toBe(false);
    expect(isWalkable(area, TOWN_EDGE + 2, 26)).toBe(false);
    // The park's hedge: only the gate leads in from the sidewalk.
    expect(isWalkable(area, 60, PARK.minZ - 1)).toBe(false);
  });

  it('leaves the town out of what NPCs path over, so their grid stays small', () => {
    const venue = extentOfLevel(area, 0);
    expect(venue.maxX - venue.minX).toBeLessThan(90);
    // The town reaches out to the far fence of the speedway.
    expect(extentOfLevel(area, 0, true).maxX).toBe(SPEEDWAY.maxX);
  });

  it('puts the salon and clothing store doors on the far sidewalk, within reach', () => {
    for (const kind of ['salon', 'tailor'] as const) {
      const s = area.stations.find((st) => st.kind === kind)!;
      expect(isWalkable(area, s.x, s.z)).toBe(true);
    }
  });

  it('has benches round the fountain and along the sidewalks, all easy to walk up to', () => {
    const benches = area.seats.filter((s) => s.kind === 'bench');
    expect(benches).toHaveLength(44);
    for (const b of benches) {
      // A step in front of the seat, toward the fountain, is open ground.
      const front = { x: b.x + Math.sin(b.rotY) * 1.2, z: b.z + Math.cos(b.rotY) * 1.2 };
      expect(isWalkable(area, front.x, front.z), b.id).toBe(true);
    }
  });
});
