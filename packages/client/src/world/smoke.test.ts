import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Smoke } from './smoke';

describe('crash smoke', () => {
  it('billows up and fades away, then is gone', () => {
    const scene = new THREE.Scene();
    const smoke = new Smoke(scene, () => 0.5);
    smoke.burst(0, 1, 0, 1);
    expect(smoke.count).toBeGreaterThan(5);
    smoke.update(1);
    expect(smoke.count).toBeGreaterThan(0);
    for (let i = 0; i < 40; i++) smoke.update(0.1);
    expect(smoke.count).toBe(0);
    expect(scene.getObjectByName('smoke')!.children).toHaveLength(0);
  });

  it('makes more smoke for a harder crash', () => {
    const soft = new Smoke(new THREE.Scene(), () => 0.5);
    const hard = new Smoke(new THREE.Scene(), () => 0.5);
    soft.burst(0, 1, 0, 0.1);
    hard.burst(0, 1, 0, 1);
    expect(hard.count).toBeGreaterThan(soft.count);
  });
});
