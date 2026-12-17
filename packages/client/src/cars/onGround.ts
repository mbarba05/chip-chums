/**
 * Sit a car on the ground where it is: at the height of the hill under it (flat
 * almost everywhere; Ridge Run climbs), nose up or down with the slope and
 * leaning with the camber.
 */
import { terrainHeight } from '@chip-chums/shared';
import type * as THREE from 'three';

/** How far apart the wheels it rests on are: along the car, and across it. */
const BASE = 3.2;
const TRACK = 1.8;

export function setOnGround(root: THREE.Object3D, x: number, z: number, rotY: number): void {
  const fx = Math.sin(rotY);
  const fz = Math.cos(rotY);
  const y = terrainHeight(x, z);
  root.rotation.order = 'YXZ';
  if (y === 0 && terrainHeight(x + fx * BASE, z + fz * BASE) === 0) {
    // On the flat (nearly everywhere): no need to feel for the slope.
    root.position.set(x, 0, z);
    root.rotation.set(0, rotY, 0);
    return;
  }
  const half = BASE / 2;
  const front = terrainHeight(x + fx * half, z + fz * half);
  const back = terrainHeight(x - fx * half, z - fz * half);
  // The car's own +x side, and its -x side.
  const sx = fz;
  const sz = -fx;
  const side = TRACK / 2;
  const plus = terrainHeight(x + sx * side, z + sz * side);
  const minus = terrainHeight(x - sx * side, z - sz * side);
  root.position.set(x, Math.max(y, (front + back) / 2), z);
  // A positive turn about x tips the nose (+z) down, so uphill is negative; a positive
  // turn about z lifts the +x side.
  root.rotation.set(-Math.atan2(front - back, BASE), rotY, Math.atan2(plus - minus, TRACK));
}
