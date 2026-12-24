import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { FADED_OPACITY, WallFader, segmentHitsBox } from './wallFader';

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

describe('segmentHitsBox', () => {
  // A wall across z = 15, like the casino's front wall.
  const wall = new THREE.Box3(v(-19, 0, 14.75), v(19, 9.5, 15.25));

  it('hits when the camera is on the other side of the wall', () => {
    expect(segmentHitsBox(v(0, 2, 10), v(0, 6, 20), wall)).toBe(true);
  });

  it('misses when both are on the same side, or the wall is past the camera', () => {
    expect(segmentHitsBox(v(0, 2, 20), v(0, 6, 28), wall)).toBe(false);
    expect(segmentHitsBox(v(0, 2, 5), v(0, 6, 12), wall)).toBe(false);
  });

  it('misses when the line passes over the top of the wall', () => {
    expect(segmentHitsBox(v(0, 12, 10), v(0, 14, 20), wall)).toBe(false);
  });
});

describe('WallFader', () => {
  function scene() {
    const material = new THREE.MeshBasicMaterial();
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(10, 5, 0.5), material);
    mesh.position.set(0, 2.5, 0);
    mesh.updateMatrixWorld(true);
    const fader = new WallFader();
    fader.add(mesh);
    return { fader, material, mesh };
  }

  it('fades a wall in the way right out (no ghost), then brings it back solid', () => {
    const { fader, material } = scene();
    for (let i = 0; i < 60; i++) fader.update(v(0, 2, 10), v(0, 2, -5), 1 / 30);
    expect(material.opacity).toBeCloseTo(FADED_OPACITY, 2);
    expect(material.visible).toBe(false);
    expect(material.transparent).toBe(true);
    expect(material.depthWrite).toBe(false);
    for (let i = 0; i < 60; i++) fader.update(v(0, 2, 20), v(0, 2, 10), 1 / 30);
    expect(material.opacity).toBe(1);
    expect(material.visible).toBe(true);
    expect(material.transparent).toBe(false);
    expect(material.depthWrite).toBe(true);
  });

  it('fades a sign overhead once you are through under it, if it asks to', () => {
    for (const fadeAbove of [false, true]) {
      const material = new THREE.MeshBasicMaterial();
      const sign = new THREE.Mesh(new THREE.BoxGeometry(8, 1.8, 0.1), material);
      sign.position.set(0, 5.2, 0);
      sign.userData.fadeAbove = fadeAbove;
      const fader = new WallFader();
      fader.add(sign);
      // Both out front: it's there to read.
      for (let i = 0; i < 60; i++) fader.update(v(0, 5, -12), v(0, 2, -3), 1 / 30);
      expect(material.opacity).toBe(1);
      // In through the gate, the camera still outside looking under it.
      for (let i = 0; i < 60; i++) fader.update(v(0, 3.4, -7), v(0, 2, 3), 1 / 30);
      expect(material.opacity).toBeCloseTo(fadeAbove ? FADED_OPACITY : 1, 2);
    }
  });

  it('leaves a hidden wall alone', () => {
    const { fader, material, mesh } = scene();
    mesh.visible = false;
    for (let i = 0; i < 30; i++) fader.update(v(0, 2, 10), v(0, 2, -5), 1 / 30);
    expect(material.opacity).toBe(1);
  });

  it('measures a wall where it really is, even inside a raised floor', () => {
    // An upper floor: the wall sits in a group lifted 10 up, matrices not yet updated.
    const floor = new THREE.Group();
    floor.position.y = 10;
    const material = new THREE.MeshBasicMaterial();
    const wall = new THREE.Mesh(new THREE.BoxGeometry(10, 5, 0.5), material);
    wall.position.set(0, 2.5, 0);
    floor.add(wall);
    const fader = new WallFader();
    fader.add(wall);
    // Camera and player up on that floor, either side of the wall.
    for (let i = 0; i < 60; i++) fader.update(v(0, 13, 10), v(0, 12, -5), 1 / 30);
    expect(material.opacity).toBeCloseTo(FADED_OPACITY, 2);
  });
});
