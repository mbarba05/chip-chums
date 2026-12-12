import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  CAMERA_LIMITS,
  OrbitCamera,
  SHOT_BLEND_SECONDS,
  applyLook,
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
