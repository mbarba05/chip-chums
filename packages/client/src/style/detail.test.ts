import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { SHADOW_MIN_RADIUS, ShadowFollow, snapped, trimShadows } from './detail';

describe('keeping the frame rate up', () => {
  it('stops only the small things casting shadows, counting their scale', () => {
    const root = new THREE.Group();
    const chip = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.05));
    const table = new THREE.Mesh(new THREE.BoxGeometry(2, 1, 1));
    const shrunk = new THREE.Mesh(new THREE.BoxGeometry(2, 1, 1));
    shrunk.scale.setScalar(0.05);
    for (const m of [chip, table, shrunk]) {
      m.castShadow = true;
      root.add(m);
    }
    expect(trimShadows(root)).toBe(2);
    expect(chip.castShadow).toBe(false);
    expect(shrunk.castShadow).toBe(false);
    expect(table.castShadow).toBe(true);
    expect(SHADOW_MIN_RADIUS).toBeLessThan(0.5);
  });

  it('keeps the shadow round you, moving it a whole texel at a time', () => {
    const sun = new THREE.DirectionalLight();
    sun.position.set(8, 20, 12);
    sun.shadow.mapSize.set(2048, 2048);
    const follow = new ShadowFollow(sun);
    follow.update({ x: 100, y: 0, z: -40 });
    // The sun looks at (about) where you are, from the same direction as before.
    expect(sun.target.position.distanceTo(new THREE.Vector3(100, 0, -40))).toBeLessThan(0.1);
    const toward = sun.position.clone().sub(sun.target.position).normalize();
    expect(toward.distanceTo(new THREE.Vector3(8, 20, 12).normalize())).toBeLessThan(1e-9);

    const right = new THREE.Vector3(1, 0, 0);
    const up = new THREE.Vector3(0, 0, 1);
    const a = snapped(new THREE.Vector3(1.01, 0, 2.49), right, up, 0.5);
    expect(a.x).toBeCloseTo(1);
    expect(a.z).toBeCloseTo(2.5);
  });
});
