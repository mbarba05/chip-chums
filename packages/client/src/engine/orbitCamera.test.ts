import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  CAMERA_LIMITS,
  OrbitCamera,
  reachInBox,
  SHOT_BLEND_SECONDS,
  applyLook,
  ceilingCap,
  orbitOffset,
} from './orbitCamera';

describe('applyLook', () => {
  const start = { yaw: 0, pitch: 0.4, distance: 8 };

  it('drags right to orbit left and drags down to look from higher up', () => {
    const next = applyLook(start, 100, 50, 0);
    expect(next.yaw).toBeLessThan(0);
    expect(next.pitch).toBeGreaterThan(start.pitch);
  });

  it('clamps pitch so the camera can look up but never flips over', () => {
    expect(applyLook(start, 0, 1e6, 0).pitch).toBe(CAMERA_LIMITS.maxPitch);
    expect(applyLook(start, 0, -1e6, 0).pitch).toBe(CAMERA_LIMITS.minPitch);
    expect(CAMERA_LIMITS.minPitch).toBeLessThan(0); // looking upward is allowed
  });

  it('zooms with the wheel within limits', () => {
    expect(applyLook(start, 0, 0, -1).distance).toBeLessThan(8);
    expect(applyLook(start, 0, 0, 100).distance).toBe(CAMERA_LIMITS.maxDistance);
    expect(applyLook(start, 0, 0, -100).distance).toBe(CAMERA_LIMITS.minDistance);
  });
});

describe('orbitOffset', () => {
  it('places the camera behind (+z) at yaw 0 and overhead at high pitch', () => {
    const behind = orbitOffset(0, 0, 5);
    expect(behind.z).toBeCloseTo(5);
    expect(behind.y).toBeCloseTo(0);
    const above = orbitOffset(0, Math.PI / 2, 5);
    expect(above.y).toBeCloseTo(5);
  });

  it('keeps the requested distance', () => {
    expect(orbitOffset(1.2, 0.7, 7).length()).toBeCloseTo(7);
  });
});

describe('OrbitCamera wall collision', () => {
  it('pulls the camera in front of a wall instead of going through it', () => {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(20, 20, 0.5));
    wall.position.set(0, 0, 3); // wall 3 units behind the player
    wall.updateMatrixWorld();
    const cam = new OrbitCamera(new THREE.PerspectiveCamera(), [wall], -100);
    cam.state = { yaw: 0, pitch: 0, distance: 10 };
    const focus = new THREE.Vector3(0, 0, 0);
    for (let i = 0; i < 5; i++) cam.update(focus, 1);
    expect(cam.camera.position.z).toBeLessThan(2.75);
    expect(cam.camera.position.z).toBeGreaterThan(0);
  });

  /** A ceiling slab 6 units up, as the casino tags them. */
  function ceiling(): THREE.Mesh {
    const slab = new THREE.Mesh(new THREE.BoxGeometry(100, 0.4, 100));
    slab.position.set(0, 6.2, 0);
    slab.userData.ceiling = true;
    slab.updateMatrixWorld();
    return slab;
  }

  it('slides along a ceiling instead of zooming in to the player', () => {
    const cam = new OrbitCamera(new THREE.PerspectiveCamera(), [ceiling()], -100);
    cam.state = { yaw: 0, pitch: 1.2, distance: 12 };
    const focus = new THREE.Vector3(0, 1.5, 0);
    for (let i = 0; i < 5; i++) cam.update(focus, 1);
    const p = cam.camera.position;
    expect(p.y).toBeLessThan(6);
    // As far back across the floor as the orbit asks for: not pulled in.
    expect(Math.hypot(p.x, p.z)).toBeCloseTo(12 * Math.cos(1.2), 5);
  });

  it('treats a floor slab below as a wall when looking up from under it', () => {
    // Standing on the slab (focus above it), with the camera looking up from below:
    const cam = new OrbitCamera(new THREE.PerspectiveCamera(), [ceiling()], -100);
    cam.state = { yaw: 0, pitch: -0.3, distance: 12 };
    const focus = new THREE.Vector3(0, 7.9, 0);
    for (let i = 0; i < 5; i++) cam.update(focus, 1);
    expect(cam.camera.position.y).toBeGreaterThan(6.4);
  });

  it('never drops below the eyes under a low ceiling', () => {
    expect(ceilingCap(6, 1.5)).toBeCloseTo(6 - CAMERA_LIMITS.wallPadding);
    expect(ceilingCap(1.6, 1.5)).toBeCloseTo(1.7);
  });
});

describe('OrbitCamera shots', () => {
  it('swoops to a fixed shot and back to the orbit', () => {
    const cam = new OrbitCamera(new THREE.PerspectiveCamera(), []);
    const focus = new THREE.Vector3(0, 2, 0);
    for (let i = 0; i < 10; i++) cam.update(focus, 0.1);
    const orbitPos = cam.camera.position.clone();

    const shot = { position: new THREE.Vector3(5, 4, 5), lookAt: new THREE.Vector3(5, 1, 0) };
    cam.setShot(shot);
    cam.update(focus, SHOT_BLEND_SECONDS / 2);
    const halfway = cam.camera.position.clone();
    expect(halfway.distanceTo(shot.position)).toBeGreaterThan(0.1); // still moving
    for (let i = 0; i < 10; i++) cam.update(focus, 0.1);
    expect(cam.camera.position.distanceTo(shot.position)).toBeLessThan(1e-6);

    cam.setShot(null);
    for (let i = 0; i < 10; i++) cam.update(focus, 0.1);
    expect(cam.camera.position.distanceTo(orbitPos)).toBeLessThan(1e-3);
  });
});

describe('reachInBox', () => {
  const room = { minX: 0, maxX: 10, minZ: 0, maxZ: 6 };
  it('runs to the nearest wall the ray meets, less the padding', () => {
    expect(reachInBox(room, { x: 5, z: 3 }, { x: 1, z: 0 }, 0)).toBeCloseTo(5);
    expect(reachInBox(room, { x: 5, z: 3 }, { x: 0, z: -1 }, 0.5)).toBeCloseTo(2.5);
    // Diagonally it meets whichever wall comes first.
    const d = Math.SQRT1_2;
    expect(reachInBox(room, { x: 5, z: 3 }, { x: d, z: d }, 0)).toBeCloseTo(3 / d);
  });

  it('is unlimited straight up and never negative', () => {
    expect(reachInBox(room, { x: 5, z: 3 }, { x: 0, z: 0 })).toBe(Infinity);
    expect(reachInBox(room, { x: 9.9, z: 3 }, { x: 1, z: 0 })).toBe(0);
  });
});

describe('a camera kept in a room', () => {
  it('stays inside however far back it is zoomed', () => {
    const cam = new OrbitCamera(new THREE.PerspectiveCamera(), []);
    const room = { minX: -5, maxX: 5, minZ: -4, maxZ: 8 };
    cam.reach = (from, dir) => reachInBox(room, from, dir);
    const focus = new THREE.Vector3(0, 2.2, 0);
    for (const yaw of [0, 1, Math.PI, -2]) {
      cam.state = { yaw, pitch: 0.45, distance: 16 };
      for (let i = 0; i < 40; i++) cam.update(focus, 0.05);
      const p = cam.camera.position;
      expect(p.x).toBeGreaterThan(room.minX);
      expect(p.x).toBeLessThan(room.maxX);
      expect(p.z).toBeGreaterThan(room.minZ);
      expect(p.z).toBeLessThan(room.maxZ);
    }
  });
});
