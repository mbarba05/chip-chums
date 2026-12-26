import type { CarDents } from '@chip-chums/shared';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { DentWork, crumple } from './dentWork';
import { SkidMarks } from './skidMarks';
import { Sparks } from './sparks';

const L = 4.4;
describe('dents', () => {
  it('push in the end that was hit, and leave the rest alone', () => {
    const moved = (x: number, y: number, z: number, d: CarDents) => {
      const p = new THREE.Vector3(x, y, z);
      crumple(p, L, d);
      return p;
    };
    for (let x = -1; x <= 1; x += 0.25) {
      const nose = moved(x, 0.6, L / 2, [3, 0, 0, 0]);
      expect(nose.z).toBeLessThan(L / 2 - 0.1);
      // (Not back into the wheels.)
      expect(nose.z).toBeGreaterThan(L / 2 - 0.65);
      expect(moved(x, 0.6, -L / 2, [3, 0, 0, 0]).z).toBe(-L / 2);
    }
    expect(moved(1, 0.7, 0.1, [0, 0, 3, 0]).x).toBeLessThan(0.9);
    expect(moved(-1, 0.7, 0.1, [0, 0, 3, 0]).x).toBe(-1);
  });

  it('can be put right again, and leave the wheels be', () => {
    const root = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(2, 0.8, L));
    const wheel = new THREE.Group();
    const tire = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.8, 0.8));
    wheel.position.set(1, 0.4, 1.4);
    wheel.add(tire);
    root.add(body, wheel);
    root.position.set(30, 0, 12);
    root.rotation.y = 1;
    const [whole, round] = [body.geometry, tire.geometry];
    const work = new DentWork(root, L, () => new Set([wheel]));
    // Got ready a panel at a time: just the one here.
    expect([work.prepare(), work.prepare()]).toEqual([true, false]);
    work.show([2, 0, 0, 0]);
    expect(body.geometry).not.toBe(whole);
    body.geometry.computeBoundingBox();
    expect(body.geometry.boundingBox!.max.z).toBeLessThan(L / 2 - 0.1);
    expect(body.geometry.boundingBox!.min.z).toBeCloseTo(-L / 2);
    expect(tire.geometry).toBe(round);
    work.show(null);
    expect(body.geometry).toBe(whole);
  });
});

describe('sparks and skid marks', () => {
  it('sparks fly, and die', () => {
    const scene = new THREE.Scene();
    const sparks = new Sparks(scene);
    sparks.burst({ x: 0, y: 1, z: 0 }, 500);
    expect(sparks.count).toBeGreaterThan(100);
    expect(sparks.count).toBeLessThanOrEqual(160);
    for (let i = 0; i < 60; i++) sparks.update(1 / 60);
    expect(sparks.count).toBe(0);
  });

  it('marks are laid while it slides, and not between slides', () => {
    const marks = new SkidMarks(new THREE.Scene());
    const across = new THREE.Vector3(1, 0, 0);
    const at = (z: number) => [new THREE.Vector3(0.9, 0, z), new THREE.Vector3(-0.9, 0, z)];
    for (let z = 0; z <= 6; z += 0.1) marks.slide('a', at(z), across, 1);
    const laid = marks.laid;
    expect(laid).toBeGreaterThan(20);
    marks.stop('a');
    marks.slide('a', at(20), across, 2);
    expect(marks.laid).toBe(laid);
    for (let z = 0; z < 900; z += 0.4) marks.slide('b', at(z), across, 3); // round again
  });
});
