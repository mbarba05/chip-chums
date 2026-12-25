import {
  BRIDGE,
  TRACKS,
  trackHeight,
  trackPoint,
  type CarPose,
  keepToBridge,
} from '@chip-chums/shared';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { setOnGround } from './onGround';

const { pretzel } = TRACKS;
const DT = 1 / 60;

/** Drive the Pretzel's middle at `speed`, from `from` to `to` meters round. */
function drive(speed: number, from: number, to: number) {
  const car = new THREE.Object3D();
  let highest = 0;
  for (let s = from; s < to; s += speed * DT) {
    const p = trackPoint(pretzel, s, 0);
    setOnGround(car, p.x, p.z, p.rotY, DT);
    highest = Math.max(highest, car.position.y - trackHeight(pretzel, s));
  }
  return { car, highest };
}

describe('a car on the ground', () => {
  it('takes off over the bumps when it’s going fast, and rolls over them when it isn’t', () => {
    expect(drive(20, 5, 40).highest).toBeGreaterThan(0.5);
    expect(drive(10, 5, 40).highest).toBeLessThan(0.2);
    // And it's down again before the ramp up to the bridge.
    expect(drive(20, 5, 38).car.position.y).toBeLessThan(0.05);
  });

  it('goes over the bridge or under it, whichever road it came by', () => {
    const middle = pretzel.line.flatMap((p, i) =>
      Math.hypot(p.x - BRIDGE.x, p.z - BRIDGE.z) < 0.4 ? [i / 2] : [],
    );
    const [over, under] = [Math.min(...middle), Math.max(...middle)];
    expect(drive(20, 30, over).car.position.y).toBeCloseTo(BRIDGE.height, 1);
    expect(drive(20, 145, under).car.position.y).toBe(0);
    // And first seen there, by the way it's pointing.
    for (const [at, y] of [
      [over, BRIDGE.height],
      [under, 0],
    ] as const) {
      const car = new THREE.Object3D();
      const p = trackPoint(pretzel, at, 0);
      setOnGround(car, p.x, p.z, p.rotY);
      expect(car.position.y).toBeCloseTo(y, 1);
    }
  });

  it('slides along a parapet instead of going over the side', () => {
    const { x, z, way, height } = BRIDGE;
    let pose: CarPose = { x, z, rotY: Math.atan2(way.x, way.z) + 0.5, speed: 15 };
    for (let i = 0; i < 40; i++) {
      const to = {
        ...pose,
        x: pose.x + Math.sin(pose.rotY) * pose.speed * DT,
        z: pose.z + Math.cos(pose.rotY) * pose.speed * DT,
      };
      pose = keepToBridge(pose, to, height, 4.4);
    }
    const across = (pose.x - x) * way.z - (pose.z - z) * way.x;
    expect(Math.abs(across)).toBeLessThan(pretzel.width / 2);
    expect((pose.x - x) * way.x + (pose.z - z) * way.z).toBeGreaterThan(4);
  });
});
