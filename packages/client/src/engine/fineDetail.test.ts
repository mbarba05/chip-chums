import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { FineDetail } from './fineDetail';

const ball = (r: number, x = 0) => {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r));
  m.position.x = x;
  return m;
};

describe('leaving out the fine detail from the air', () => {
  const scene = new THREE.Scene();
  const head = ball(0.5);
  const whisker = ball(0.05);
  const house = ball(5, 10);
  head.add(whisker);
  scene.add(head, house);
  scene.updateMatrixWorld();
  const seen = () => [house, head, whisker].map((o) => o.layers.mask !== 0);
  const detail = new FineDetail(scene);

  it('skips specks, and brings them back closer to and on landing', () => {
    detail.update(0, true, new THREE.Vector3(0, 120, 0));
    expect(seen()).toEqual([true, true, false]);
    detail.update(1, true, new THREE.Vector3(0, 600, 0));
    expect(seen()).toEqual([true, false, false]);
    detail.update(2, true, new THREE.Vector3(0, 10, 0));
    expect(seen()).toEqual([true, true, true]);
    detail.update(3, true, new THREE.Vector3(0, 600, 0));
    detail.update(3.01, false, new THREE.Vector3(0, 600, 0));
    expect(seen()).toEqual([true, true, true]);
  });

  it('gives things back when they leave the town', () => {
    detail.update(5, true, new THREE.Vector3(0, 600, 0));
    scene.remove(head);
    detail.update(6, true, new THREE.Vector3(0, 600, 0));
    expect(head.layers.mask).toBe(1);
  });
});
