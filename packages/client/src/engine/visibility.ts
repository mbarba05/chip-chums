/**
 * Leaving out what can't be seen, so slower computers have less to draw. Two kinds of thing:
 *
 * - What's behind walls. Between two rooms (or a room and the street), you only see through the
 *   openings: a straight line from the camera to a thing has to leave the camera's room by one of
 *   its openings, and come into the thing's room by one of that room's. No line, no need to draw it.
 * - Specks: whatever's too small, for how far off it is, to make out.
 *
 * Things are left out only while a picture is being drawn, and put straight back. So this never
 * argues with whatever else shows, hides or changes them.
 */
import * as THREE from 'three';
import { place } from './place';

/** A box of space with solid walls round it (`inside` reaches to the walls' inner faces). */
export interface Room {
  id: string;
  inside: THREE.Box3;
}
/** A way to see from one room into another ('outside' is everywhere else). */
export interface Opening {
  between: readonly [string, string];
  box: THREE.Box3;
}
export interface Building {
  rooms: readonly Room[];
  /** The outsides of its walls: beyond all of these is out of doors. */
  shell: readonly THREE.Box3[];
  openings: readonly Opening[];
}

export const OUTSIDE = 'outside';

/** Things move a little between looks round, and so does the camera within a frame (meters). */
const SLACK = 0.5;
/** Seconds between looks round the scene for what's in it. */
const EVERY = 0.25;
/** A ball round any critter, hat and ears and all: how high its middle is, and its radius. */
const CRITTER = { y: 1.4, r: 2.2 };

/** Which room a box is in, or null if it's part of the walls, or in more than one. */
export function roomOf(building: Building, box: THREE.Box3): string | null {
  for (const room of building.rooms) if (room.inside.containsBox(box)) return room.id;
  return building.shell.some((s) => s.intersectsBox(box)) ? null : OUTSIDE;
}

/** Does the line from `a` to `b` pass within `r` of the box? (Never no when it does.) */
export function passes(a: THREE.Vector3, b: THREE.Vector3, box: THREE.Box3, r: number): boolean {
  // (This runs thousands of times a frame, so it's written out plainly to be quick.)
  const { min, max } = box;
  span.from = 0;
  span.to = 1;
  return (
    within(a.x, b.x, min.x - r, max.x + r) &&
    within(a.z, b.z, min.z - r, max.z + r) &&
    within(a.y, b.y, min.y - r, max.y + r)
  );
}

/** How much of the line (0 its start → 1 its end) is still inside the box. */
const span = { from: 0, to: 1 };
/** Narrow that down to what's between `min` and `max` one way. Is there any left? */
function within(a: number, b: number, min: number, max: number): boolean {
  const d = b - a;
  if (Math.abs(d) < 1e-9) return a >= min && a <= max;
  const t0 = (min - a) / d;
  const t1 = (max - a) / d;
  span.from = Math.max(span.from, Math.min(t0, t1));
  span.to = Math.min(span.to, Math.max(t0, t1));
  return span.from <= span.to;
}

/** Could something `r` big at `b`, in one room, be seen from `a` in another? */
export function seenBetween(
  building: Building,
  a: THREE.Vector3,
  aRoom: string,
  b: THREE.Vector3,
  bRoom: string,
  r: number,
): boolean {
  if (aRoom === bRoom) return true;
  return through(building, aRoom, a, b, r) && through(building, bRoom, a, b, r);
}

function through(
  { openings }: Building,
  room: string,
  a: THREE.Vector3,
  b: THREE.Vector3,
  r: number,
): boolean {
  for (const { between, box } of openings)
    if ((between[0] === room || between[1] === room) && passes(a, b, box, r)) return true;
  return false;
}

interface Thing {
  object: THREE.Object3D;
  /** The middle of it, in its own space, and how big it is in the world. */
  middle: THREE.Vector3;
  radius: number;
  room: string | null;
  /** Hidden whole, with everything on it (a critter), rather than piece by piece. */
  whole: boolean;
}

export interface Sight {
  /** Leave out things smaller than this for how far off they are (radius over distance). */
  speck: number;
  /** Solid walls? (Not while one has faded away to let the camera see in.) */
  walls: boolean;
}

export class Visibility {
  private things: Thing[] = [];
  private next = 0;
  private readonly masks: Array<[THREE.Object3D, number]> = [];
  private readonly unseen: THREE.Object3D[] = [];
  private readonly unshaded: THREE.Object3D[] = [];
  /** Where each still thing was, last time its room was worked out. */
  private readonly known = new WeakMap<
    THREE.Object3D,
    { matrix: THREE.Matrix4; radius: number; middle: THREE.Vector3; room: string | null }
  >();

  constructor(
    private readonly scene: THREE.Scene,
    private readonly building: Building,
  ) {}

  /** Draw with whatever can't be seen left out. */
  draw(time: number, eye: THREE.Vector3, sight: Sight, picture: () => void): void {
    place(this.scene);
    if (time >= this.next || time < this.next - EVERY) {
      this.next = time + EVERY;
      this.things = [];
      this.look(this.scene, false);
    }
    this.leaveOut(eye, sight);
    this.scene.matrixWorldAutoUpdate = false; // (just done)
    try {
      picture();
    } finally {
      this.scene.matrixWorldAutoUpdate = true;
      for (const [o, mask] of this.masks) o.layers.mask = mask;
      for (const o of this.unseen) o.visible = true;
      for (const o of this.unshaded) o.castShadow = true;
      this.masks.length = this.unseen.length = this.unshaded.length = 0;
    }
  }

  private leaveOut(eye: THREE.Vector3, { speck, walls }: Sight): void {
    const { building } = this;
    const from = walls ? roomOf(building, box.set(eye, eye)) : null;
    for (const { object: o, middle, radius, room, whole } of this.things) {
      if (whole) at.setFromMatrixPosition(o.matrixWorld).add(middle);
      else at.copy(middle).applyMatrix4(o.matrixWorld);
      // Critters walk about, so where they are is worked out afresh each time.
      const where = whole ? roomOf(building, box.set(at, at)) : room;
      const hidden =
        (!whole && radius < speck * at.distanceTo(eye)) ||
        (from !== null &&
          where !== null &&
          !seenBetween(building, eye, from, at, where, radius + SLACK));
      if (!hidden) {
        // (The floors don't shade each other, so what's on one would cast its shadow through
        // to the next: an odd patch, coming and going as this leaves things out.)
        const otherFloor = from !== null && where !== null && from !== where;
        if (otherFloor && from !== OUTSIDE && where !== OUTSIDE) this.unshade(o, whole);
        continue;
      }
      if (whole) {
        if (!o.visible) continue;
        o.visible = false;
        this.unseen.push(o);
      } else {
        this.masks.push([o, o.layers.mask]);
        o.layers.mask = 0;
      }
    }
  }

  private unshade(o: THREE.Object3D, whole: boolean): void {
    if (o.castShadow) {
      o.castShadow = false;
      this.unshaded.push(o);
    }
    if (whole) for (const child of o.children) this.unshade(child, true);
  }

  private look(o: THREE.Object3D, onCritter: boolean): void {
    if (!o.visible) return;
    const critter = !onCritter && o.userData.animal === true;
    if (critter)
      this.things.push({
        object: o,
        middle: new THREE.Vector3(0, CRITTER.y, 0),
        radius: CRITTER.r,
        room: null,
        whole: true,
      });
    const mesh = o as THREE.Mesh & { isInstancedMesh?: boolean };
    if (mesh.isMesh && !mesh.isInstancedMesh && o.frustumCulled)
      this.things.push(this.weigh(mesh, onCritter || critter));
    for (const child of o.children) this.look(child, onCritter || critter);
  }

  private weigh(mesh: THREE.Mesh, onCritter: boolean): Thing {
    const was = this.known.get(mesh);
    if (was?.matrix.equals(mesh.matrixWorld)) return { object: mesh, whole: false, ...was };
    const { geometry } = mesh;
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    const { center, radius } = geometry.boundingSphere!;
    const sizeAs = (mesh.userData.sizeAs as number | undefined) ?? 0;
    const now = {
      matrix: mesh.matrixWorld.clone(),
      radius: Math.max(radius, sizeAs) * mesh.matrixWorld.getMaxScaleOnAxis(),
      middle: center,
      // (What's on a critter goes when the critter goes.)
      room: onCritter
        ? null
        : roomOf(this.building, box.copy(geometry.boundingBox!).applyMatrix4(mesh.matrixWorld)),
    };
    this.known.set(mesh, now);
    return { object: mesh, whole: false, ...now };
  }
}

const box = new THREE.Box3();
const at = new THREE.Vector3();
