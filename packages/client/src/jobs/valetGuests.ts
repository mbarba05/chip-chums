/**
 * Valet guests, drawn: at the wheel as they drive in (and away again), beside
 * their car at the front doors (keys in hand, waving a valet over), or waiting
 * at the valet pick-up for their car to come round (walking out to it from the doors). The server says which guest
 * is where, in each car's snapshot.
 *
 * Once a valet takes their keys the guest is gone from the snapshot, but not
 * from the street: they stroll off into the casino through the front doors
 * (just on screen: nothing waits on them).
 */
import { ROAD, STREET, VALET_WAIT_SPOT, type CarSnapshot } from '@chip-chums/shared';
import * as THREE from 'three';
import { buildCharacter, type CharacterRig } from '../characters/character';

interface Pose {
  x: number;
  z: number;
  rotY: number;
}

export interface GuestCars {
  ids(): string[];
  get(id: string): CarSnapshot | undefined;
  poseOf(id: string): Pose | undefined;
  /** Where a car's driver sits, and how big they're drawn there. */
  seatOf(id: string): { x: number; y: number; z: number; rotY: number; scale: number } | null;
}

/** How far from the car's middle a guest stands, beside the door on the casino's side. */
const BESIDE = 1.55;
/**
 * A guest's stroll into the casino: up to the front doors, in, and on to somewhere they'd
 * go (the slots, the cashier, the bar), between the tables. There they stop, look about, and
 * fade into the crowd, rather than vanish in the doorway.
 */
export const INTO_CASINO: Array<Array<{ x: number; z: number }>> = [
  // Over to the slot machines.
  [
    { x: 0, z: 12.2 },
    { x: 6, z: 11 },
    { x: 14.6, z: 7.5 },
  ],
  // Down past the poker table to the cashier.
  [
    { x: 0, z: 12.2 },
    { x: 5.5, z: 9 },
    { x: 6, z: 1.5 },
    { x: 6.2, z: -6 },
    { x: 10, z: -10.2 },
  ],
  // Across to the bar.
  [
    { x: 0, z: 12.2 },
    { x: 0, z: 1.5 },
    { x: -6, z: 0.6 },
    { x: -7.6, z: -6.5 },
    { x: -15, z: -7.8 },
  ],
];
const DOORS = { x: 0, z: STREET.minZ + 0.4 };
const STROLL_SPEED = 2.6;
/** Once there: a moment looking about, then this long to fade away (seconds). */
const LINGER = 1.6;
const FADE = 1.1;
/** However it goes, a stroller is gone after this long (seconds). */
const STROLL_MAX = 40;

type Where = NonNullable<CarSnapshot['guest']>['where'];

interface Entry {
  rig: CharacterRig;
  key: string;
  waveAt: number;
  where: Where;
  /** Walking out of the casino to the pick-up: the next step (past the end: in the queue). */
  walk: number;
}

/** Out through the front doors, over the crosswalk and along the far sidewalk to the pick-up. */
const OUT_OF_CASINO = { x: 0, z: STREET.minZ - 0.6 };
const WAY_OUT = [
  { x: 0, z: STREET.minZ + 1.4 },
  { x: 0, z: ROAD.maxZ + 1.6 },
];

interface Stroller {
  rig: CharacterRig;
  /** Up to the doors, then one of the routes inside. */
  route: Array<{ x: number; z: number }>;
  leg: number;
  until: number;
  /** When they got where they were going. */
  arrived: number | null;
  /** Their own see-through copies of their materials, once they start to fade. */
  fading: THREE.Material[] | null;
}

/** A step toward a point (turning to face it); true once there. */
function walkToward(root: THREE.Object3D, to: { x: number; z: number }, step: number): boolean {
  const dx = to.x - root.position.x;
  const dz = to.z - root.position.z;
  const left = Math.hypot(dx, dz);
  if (left <= step) {
    root.position.set(to.x, 0, to.z);
    return true;
  }
  root.position.x += (dx / left) * step;
  root.position.z += (dz / left) * step;
  root.rotation.y = Math.atan2(dx, dz);
  return false;
}

export class ValetGuests {
  private readonly rigs = new Map<string, Entry>();
  private readonly strollers: Stroller[] = [];
  private readonly group = new THREE.Group();
  private lastTime = 0;

  constructor(scene: THREE.Scene) {
    this.group.name = 'valet-guests';
    scene.add(this.group);
  }

  /** Where a car's guest is standing, if they're out of the car and in view. */
  guestAt(carId: string): { x: number; z: number } | undefined {
    const r = this.rigs.get(carId);
    return r && r.where !== 'driving'
      ? { x: r.rig.root.position.x, z: r.rig.root.position.z }
      : undefined;
  }

  update(cars: GuestCars, time: number): void {
    const dt = Math.min(0.1, Math.max(0, time - this.lastTime));
    this.lastTime = time;
    const seen = new Set<string>();
    let waiting = 0;
    for (const id of cars.ids()) {
      const snap = cars.get(id);
      const pose = cars.poseOf(id);
      if (!snap?.guest || !pose) continue;
      seen.add(id);
      const key = JSON.stringify(snap.guest.look);
      let entry = this.rigs.get(id);
      if (!entry || entry.key !== key) {
        if (entry) this.group.remove(entry.rig.root);
        entry = {
          rig: buildCharacter(snap.guest.look),
          key,
          waveAt: time + Math.random() * 3,
          where: snap.guest.where,
          walk: 0,
        };
        this.group.add(entry.rig.root);
        this.rigs.set(id, entry);
        // Just come out for their car: from the doors, across to the pick-up.
        if (snap.guest.where === 'stand') {
          entry.rig.root.position.set(OUT_OF_CASINO.x, 0, OUT_OF_CASINO.z);
          entry.walk = 1;
        }
      }
      entry.where = snap.guest.where;
      const root = entry.rig.root;
      const seat = snap.guest.where === 'driving' ? cars.seatOf(id) : null;
      if (seat) {
        // At the wheel.
        entry.rig.setSitting(true, 0);
        root.position.set(seat.x, seat.y, seat.z);
        root.rotation.y = seat.rotY;
        root.scale.setScalar(seat.scale);
        entry.rig.animate(time, 0);
        continue;
      }
      entry.rig.setSitting(false);
      root.scale.setScalar(1);
      if (snap.guest.where === 'car') {
        // Beside the car, on the doors' side (whichever side has the lower z).
        const lx = Math.cos(pose.rotY);
        const lz = -Math.sin(pose.rotY);
        const side = lz <= 0 ? 1 : -1;
        root.position.set(pose.x + lx * side * BESIDE, 0, pose.z + lz * side * BESIDE);
        root.rotation.y = Math.atan2(pose.x - root.position.x, pose.z - root.position.z) + 0.9;
        // Keys in hand: a wave every few seconds to catch a valet's eye.
        if (time >= entry.waveAt) {
          entry.rig.playEmote('wave', time);
          entry.waveAt = time + 4 + Math.random() * 3;
        }
      } else {
        // In a little queue on the far sidewalk by the pick-up, looking out at the street.
        const spot = {
          x: VALET_WAIT_SPOT.x + waiting * 0.9,
          z: VALET_WAIT_SPOT.z + (waiting % 2) * 0.4,
        };
        waiting++;
        if (entry.walk > 0) {
          const to = WAY_OUT[entry.walk - 1] ?? spot;
          if (walkToward(root, to, STROLL_SPEED * dt))
            entry.walk = entry.walk <= WAY_OUT.length ? entry.walk + 1 : 0;
          entry.rig.animate(time, STROLL_SPEED);
          continue;
        }
        root.position.set(spot.x, 0, spot.z);
        root.rotation.y = Math.PI;
      }
      entry.rig.animate(time, 0);
    }
    for (const [id, entry] of this.rigs) {
      if (seen.has(id)) continue;
      this.rigs.delete(id);
      // Handed over their keys (the car's still here): off they go into the casino.
      if (entry.where === 'car' && cars.get(id)) {
        const inside = INTO_CASINO[Math.floor(Math.random() * INTO_CASINO.length)]!;
        this.strollers.push({
          rig: entry.rig,
          route: [DOORS, ...inside],
          leg: 0,
          until: time + STROLL_MAX,
          arrived: null,
          fading: null,
        });
      } else this.group.remove(entry.rig.root);
    }
    this.stroll(time, dt);
  }

  /** Guests walking in through the front doors and on to somewhere inside, then fading away. */
  private stroll(time: number, dt: number): void {
    for (let i = this.strollers.length - 1; i >= 0; i--) {
      const s = this.strollers[i]!;
      const root = s.rig.root;
      const to = s.route[s.leg];
      if (time >= s.until) {
        this.drop(i);
        continue;
      }
      if (to) {
        if (walkToward(root, to, STROLL_SPEED * dt)) s.leg++;
        s.rig.animate(time, STROLL_SPEED);
        continue;
      }
      // There: stand a moment, then fade into the crowd.
      s.arrived ??= time;
      s.rig.animate(time, 0);
      const t = (time - s.arrived - LINGER) / FADE;
      if (t <= 0) continue;
      if (t >= 1) {
        this.drop(i);
        continue;
      }
      s.fading ??= seeThrough(root);
      for (const m of s.fading) m.opacity = 1 - t;
    }
  }

  private drop(i: number): void {
    const s = this.strollers[i]!;
    this.group.remove(s.rig.root);
    for (const m of s.fading ?? []) m.dispose();
    this.strollers.splice(i, 1);
  }
}

/** Give a critter its own see-through materials (and no outline) to fade out with. */
function seeThrough(root: THREE.Object3D): THREE.Material[] {
  const copies: THREE.Material[] = [];
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const swap = (m: THREE.Material) => {
      const c = m.clone();
      c.transparent = true;
      c.userData.outlineParameters = { visible: false };
      copies.push(c);
      return c;
    };
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(swap) : swap(mesh.material);
  });
  return copies;
}
