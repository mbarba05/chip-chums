import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { setReal } from '../style/finish';
import { WallFader } from './wallFader';

describe('WallFader with two looks', () => {
  it("fades a wall's realistic stand-in along with its cartoon material", () => {
    const toon = new THREE.MeshBasicMaterial();
    const real = new THREE.MeshBasicMaterial();
    setReal(toon, real);
    const wall = new THREE.Mesh(new THREE.BoxGeometry(4, 4, 0.2), toon);
    const fader = new WallFader();
    fader.add(wall);

    // The wall stands between the camera and you.
    for (let i = 0; i < 200; i++)
      fader.update(new THREE.Vector3(0, 0, 10), new THREE.Vector3(0, 0, -10), 0.05);
    expect([toon.visible, real.visible]).toEqual([false, false]);

    // And once it's out of the way, both are back.
    for (let i = 0; i < 200; i++)
      fader.update(new THREE.Vector3(0, 0, 30), new THREE.Vector3(0, 0, 20), 0.05);
    expect([toon.visible, real.visible]).toEqual([true, true]);
  });
});
