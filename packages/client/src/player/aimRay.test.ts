import { CASINO_FLOOR } from '@chip-chums/shared';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { ShotShow } from '../world/shotShow';
import { aimAt } from './aimRay';

// Standing in Main Street looking east, the camera behind and above.
const me = { x: -10, z: 29.5 };
const eye = new THREE.Vector3(-14, 2.6, 29.5);
const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).sub(eye).normalize();
const body = (id: string, x: number, z = 29.5) => ({ id, x, y: 0, z });
const shoot = (dir: THREE.Vector3, bodies = [body('ben', 0)], cars: never[] | object[] = []) =>
  aimAt(CASINO_FLOOR, me, eye, dir, 40, bodies, cars as never);

describe('aiming', () => {
  it('hits the first one in the way', () => {
    expect(shoot(at(0, 1.4, 29.5)).id).toBe('ben');
    expect(shoot(at(0, 1.4, 29.5), [body('ben', 0), body('cat', -4)]).id).toBe('cat');
  });
  it('misses past them, over them, and anyone behind you', () => {
    expect(shoot(at(0, 1.4, 31)).id).toBeNull();
    expect(shoot(at(0, 4, 29.5)).id).toBeNull();
    expect(shoot(at(0, 1.4, 29.5), [body('back', -12.5)]).id).toBeNull();
  });
  it('is stopped by the ground, a car and a wall', () => {
    const ground = shoot(at(-6, 0, 29.5));
    expect(ground.id).toBeNull();
    expect(ground.end.y).toBeCloseTo(0.03);
    expect(shoot(at(0, 1, 29.5), undefined, [[{ x: -4, z: 29.5, r: 1 }]]).id).toBeNull();
    const north = new THREE.Vector3(0, -0.02, -1).normalize();
    const back = new THREE.Vector3(-10, 2.6, 33);
    const wall = aimAt(CASINO_FLOOR, me, back, north, 40, [body('in', -10, 4)], []);
    expect(wall.id).toBeNull();
    expect(wall.end.z).toBeGreaterThan(12);
  });
});

it('streaks fly, and are done', () => {
  const show = new ShotShow(new THREE.Scene());
  show.fire(new THREE.Vector3(), [new THREE.Vector3(0, 0, 20)], new Set());
  show.update(1 / 60);
  expect(show.flying).toBe(1);
  for (let i = 0; i < 30; i++) show.update(1 / 60);
  expect(show.flying).toBe(0);
});
