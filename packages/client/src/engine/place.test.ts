import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { place } from './place';

describe('working out where things are', () => {
  const build = () => {
    const scene = new THREE.Scene();
    const car = new THREE.Group();
    const wheel = new THREE.Mesh();
    const hub = new THREE.Mesh();
    wheel.position.set(1, 0, 0);
    hub.position.set(0, 0.5, 0);
    scene.add(car);
    car.add(wheel);
    wheel.add(hub);
    place(scene);
    return { scene, car, wheel, hub };
  };
  /** Where `place` says each thing is, against Three.js working it all out afresh. */
  const check = (scene: THREE.Object3D) => {
    place(scene);
    const all: THREE.Object3D[] = [];
    scene.traverse((o) => all.push(o));
    const ours = all.map((o) => o.matrixWorld.toArray());
    scene.updateMatrixWorld(true);
    expect(ours).toEqual(all.map((o) => o.matrixWorld.toArray()));
  };

  it('agrees with Three.js as things move, turn and grow', () => {
    const { scene, car, wheel, hub } = build();
    check(scene);
    car.position.x = 5;
    check(scene);
    wheel.rotation.z = 1;
    check(scene);
    hub.scale.setScalar(2);
    check(scene);
  });

  it('keeps up when something is taken off one thing and put on another', () => {
    const { scene, car, hub } = build();
    car.position.x = 5;
    place(scene);
    scene.add(hub);
    check(scene);
    hub.removeFromParent();
    car.add(hub);
    check(scene);
  });

  it('is not fooled by someone else having worked out part of it', () => {
    const { scene, car, wheel, hub } = build();
    car.position.x = 5;
    wheel.getWorldPosition(new THREE.Vector3()); // does the car and wheel, not the hub
    place(scene);
    expect(new THREE.Vector3().setFromMatrixPosition(hub.matrixWorld).x).toBe(6);
  });

  it('follows things placed by hand, and what is on them', () => {
    const { scene, car } = build();
    car.matrixAutoUpdate = false;
    car.matrix.makeTranslation(0, 3, 0);
    check(scene);
    car.matrix.makeTranslation(0, 4, 0);
    check(scene);
  });

  it('leaves alone what has not moved', () => {
    const { scene, hub } = build();
    let sums = 0;
    const real = hub.updateMatrix.bind(hub);
    hub.updateMatrix = () => (sums++, real());
    place(scene);
    expect(sums).toBe(0);
    hub.position.x = 1;
    place(scene);
    expect(sums).toBe(1);
  });
});
