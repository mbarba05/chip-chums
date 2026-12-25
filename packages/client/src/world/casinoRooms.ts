/**
 * The casino's rooms, and the openings between them and the street: what can be seen from
 * where (see engine/visibility.ts).
 */
import { DOWNS_DOOR, STOREY_HEIGHT, WALL_GAP, type AreaLayout } from '@chip-chums/shared';
import * as THREE from 'three';
import { OUTSIDE, type Building, type Opening, type Room } from '../engine/visibility';
import { BACK_DOOR_HEIGHT } from './casino';
import { BALCONY_DOOR_HEIGHT, DOOR_HEIGHT, WALL_THICKNESS } from './outside';
import { UPPER_WALL_HEIGHT } from './upstairs';
import { DOOR_HEIGHT as WING_DOOR_HEIGHT } from './wing';

const DOWNSTAIRS = 'downstairs';
const UPSTAIRS = 'upstairs';
/** The slab between the floors (its underside is a little lower than it's thick). */
const SLAB = 0.45;
/** Nothing's under the floor: things sunk into it are still in the room. */
const UNDER = -2;
const HALF_WALL = WALL_THICKNESS / 2;

const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) =>
  new THREE.Box3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1));

export function casinoRooms(layout: AreaLayout): Building {
  const { minX, maxX, minZ, maxZ } = layout.bounds;
  // The middles of the walls.
  const [left, right, back, front] = [
    minX - WALL_GAP,
    maxX + WALL_GAP,
    minZ - WALL_GAP,
    maxZ + WALL_GAP,
  ];
  const top = STOREY_HEIGHT + UPPER_WALL_HEIGHT;
  const within = (y0: number, y1: number, d: number) =>
    box(left + d, right - d, y0, y1, back + d, front - d);

  const rooms: Room[] = [
    { id: DOWNSTAIRS, inside: within(UNDER, STOREY_HEIGHT - SLAB, HALF_WALL) },
    { id: UPSTAIRS, inside: within(STOREY_HEIGHT - 0.02, top, HALF_WALL) },
  ];
  const shell = [within(UNDER, top + 0.3, -HALF_WALL)];
  const openings: Opening[] = [];
  const open = (a: string, b: string, at: THREE.Box3) =>
    openings.push({ between: [a, b], box: at });

  const door = layout.frontDoor;
  if (door) {
    const w = door.width / 2;
    const [z0, z1] = [front - HALF_WALL, front + HALF_WALL];
    open(DOWNSTAIRS, OUTSIDE, box(door.x - w, door.x + w, 0, DOOR_HEIGHT, z0, z1));
  }
  if (layout.outdoors) {
    const { x, width } = DOWNS_DOOR;
    const [z0, z1] = [back - HALF_WALL, back + HALF_WALL];
    open(DOWNSTAIRS, OUTSIDE, box(x - width / 2, x + width / 2, 0, BACK_DOOR_HEIGHT, z0, z1));
  }
  for (const floor of layout.floors.filter((f) => f.level === 1)) {
    const [y0, y1] = [STOREY_HEIGHT - SLAB, STOREY_HEIGHT];
    for (const h of floor.holes)
      open(
        DOWNSTAIRS,
        UPSTAIRS,
        // (The stairwell runs on to the back wall.)
        box(h.minX, h.maxX, y0, y1, h.minZ <= minZ ? back : h.minZ, h.maxZ),
      );
    // The slab stops just short of the front wall.
    open(DOWNSTAIRS, UPSTAIRS, box(left, right, y0, y1, maxZ + 0.6, front));
    for (const d of floor.balcony?.doors ?? [])
      open(
        UPSTAIRS,
        OUTSIDE,
        box(
          d.x - d.width / 2,
          d.x + d.width / 2,
          floor.y - SLAB,
          floor.y + BALCONY_DOOR_HEIGHT,
          front - HALF_WALL,
          front + HALF_WALL,
        ),
      );
  }

  for (const wing of layout.wings ?? []) {
    const side = wing.side ?? 1;
    const b = wing.bounds;
    const shared = side === 1 ? right : left;
    const far = side === 1 ? b.maxX + WALL_GAP : b.minX - WALL_GAP;
    const [x0, x1] = [Math.min(shared, far), Math.max(shared, far)];
    const [z0, z1] = [b.minZ - WALL_GAP, b.maxZ + WALL_GAP];
    rooms.push({
      id: wing.id,
      inside: box(
        x0 + HALF_WALL,
        x1 - HALF_WALL,
        UNDER,
        STOREY_HEIGHT,
        z0 + HALF_WALL,
        z1 - HALF_WALL,
      ),
    });
    shell.push(
      box(
        x0 - HALF_WALL,
        x1 + HALF_WALL,
        UNDER,
        STOREY_HEIGHT + 0.8,
        z0 - HALF_WALL,
        z1 + HALF_WALL,
      ),
    );
    const w = wing.door.width / 2;
    open(
      DOWNSTAIRS,
      wing.id,
      box(
        shared - HALF_WALL,
        shared + HALF_WALL,
        0,
        WING_DOOR_HEIGHT,
        wing.door.z - w,
        wing.door.z + w,
      ),
    );
  }
  return { rooms, shell, openings };
}
