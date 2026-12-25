/**
 * Sit a car on the ground where it is: at the height of the hill under it (flat
 * almost everywhere; Ridge Run climbs, and the Pretzel has a bridge), nose up or
 * down with the slope and leaning with the camber. Going fast over a crest, it
 * takes off, and comes down where the ground does.
 */
import { BRIDGE, groundUnder, overBridge } from '@chip-chums/shared';
import type * as THREE from 'three';

/** How far apart the wheels it rests on are: along the car, and across it. */
const BASE = 3.2;
const TRACK = 1.8;
/** How hard a car in the air is pulled down (m/s²), and the fastest it goes up (m/s). */
const GRAVITY = 11;
const FASTEST_UP = 6;
/** Further than this in one go (m) and it was put there, not driven. */
const PUT_THERE = 8;

/** How high a car is, and how fast it's going up (or down). */
interface Ride {
  y: number;
  up: number;
}

export function setOnGround(
  root: THREE.Object3D,
  x: number,
  z: number,
  rotY: number,
  dt = 0,
): void {
  const fx = Math.sin(rotY);
  const fz = Math.cos(rotY);
  let ride = root.userData.ride as Ride | undefined;
  if (!ride || Math.hypot(x - root.position.x, z - root.position.z) > PUT_THERE) {
    // First seen at the crossing: the way it's pointing says which road it's on.
    const onDeck = overBridge(x, z) && Math.abs(fx * BRIDGE.way.x + fz * BRIDGE.way.z) > 0.7;
    ride = { y: groundUnder(x, z, onDeck ? BRIDGE.height : 0), up: 0 };
    root.userData.ride = ride;
  }
  const { y: was } = ride;
  const height = (dx: number, dz: number) => groundUnder(x + dx, z + dz, was);
  const y = height(0, 0);
  root.rotation.order = 'YXZ';
  if (was === 0 && y === 0 && height(fx * BASE, fz * BASE) === 0) {
    // On the flat (nearly everywhere): no need to feel for the slope.
    ride.up = 0;
    root.position.set(x, 0, z);
    root.rotation.set(0, rotY, 0);
    return;
  }
  const half = BASE / 2;
  const front = height(fx * half, fz * half);
  const back = height(-fx * half, -fz * half);
  const ground = Math.max(y, (front + back) / 2);
  if (dt > 0) {
    const up = ride.up - GRAVITY * dt;
    const flying = was + up * dt;
    if (flying > ground + 0.01) {
      // The ground's dropped away faster than it can fall: it's in the air, nose easing down.
      ride.y = flying;
      ride.up = up;
      root.position.set(x, flying, z);
      root.rotation.set(root.rotation.x + 0.3 * dt, rotY, root.rotation.z);
      return;
    }
    ride.up = Math.min(FASTEST_UP, (ground - was) / dt);
  }
  ride.y = ground;
  // The car's own +x side, and its -x side.
  const sx = fz;
  const sz = -fx;
  const side = TRACK / 2;
  const plus = height(sx * side, sz * side);
  const minus = height(-sx * side, -sz * side);
  root.position.set(x, ground, z);
  // A positive turn about x tips the nose (+z) down, so uphill is negative; a positive
  // turn about z lifts the +x side.
  root.rotation.set(-Math.atan2(front - back, BASE), rotY, Math.atan2(plus - minus, TRACK));
}
