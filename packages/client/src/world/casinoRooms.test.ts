import { CASINO_FLOOR, STOREY_HEIGHT } from '@chip-chums/shared';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { OUTSIDE, roomOf, seenBetween } from '../engine/visibility';
import { casinoRooms } from './casinoRooms';

const building = casinoRooms(CASINO_FLOOR);
const { bounds, frontDoor, wings = [] } = CASINO_FLOOR;
const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const room = (p: THREE.Vector3) => roomOf(building, new THREE.Box3(p, p));
const seen = (a: THREE.Vector3, b: THREE.Vector3) =>
  seenBetween(building, a, room(a)!, b, room(b)!, 0.5);

describe("the casino's rooms", () => {
  const door = frontDoor!.x;
  const inside = at(door, 1.5, bounds.maxZ - 3);
  const street = at(door, 1.5, bounds.maxZ + 12);
  const up = at(0, STOREY_HEIGHT + 1.5, bounds.minZ + 2);

  it('knows each floor, the wings and the street apart', () => {
    const middles = wings.map(({ bounds: b }) =>
      at((b.minX + b.maxX) / 2, 1, (b.minZ + b.maxZ) / 2),
    );
    const rooms = [inside, up, street, ...middles].map(room);
    expect(rooms).not.toContain(null);
    expect(room(street)).toBe(OUTSIDE);
    expect(new Set(rooms).size).toBe(rooms.length);
  });

  it('sees the street through the front doors, and not through the wall', () => {
    expect(seen(inside, street)).toBe(true);
    const corner = bounds.minX + 1;
    expect(seen(at(corner, 1.5, bounds.maxZ - 3), at(corner, 1.5, bounds.maxZ + 12))).toBe(false);
  });

  it('sees into each wing through its doorway', () => {
    for (const { side = 1, door: d, bounds: b } of wings) {
      const lobby = at((side === 1 ? bounds.maxX : bounds.minX) - side * 4, 1.5, d.z);
      expect(seen(lobby, at((b.minX + b.maxX) / 2, 1.5, d.z))).toBe(true);
    }
  });
});
