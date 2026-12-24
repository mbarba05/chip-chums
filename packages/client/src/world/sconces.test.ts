import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { finish } from '../style/finish';
import { toon } from '../style/toon';
import { clearWall } from './sconces';

const ROOM = { minX: -10, maxX: 10, minZ: -8, maxZ: 8 };
const box = (
  w: number,
  h: number,
  d: number,
  m: THREE.Material,
  x: number,
  y: number,
  z: number,
) => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  mesh.position.set(x, y, z);
  mesh.updateMatrixWorld();
  return mesh;
};
const paper = finish(toon('#4b1f63'), 'wallpaper');
const back = () => box(24, 9, 0.5, paper, 0, 4.5, -9);

describe('where the wall lamps go', () => {
  it('puts them on the wallpaper, facing the room', () => {
    const spots = clearWall([back()], ROOM, 0, false);
    expect(spots.length).toBeGreaterThan(3);
    for (const { at, out } of spots) {
      expect(at.z).toBeCloseTo(-8.75);
      expect(out.z).toBeCloseTo(1);
    }
  });

  it('keeps clear of doors, screens and anything else on the wall', () => {
    const screen = box(5, 3, 0.2, toon('#000000'), 0, 3.5, -8.6);
    const spots = clearWall([back(), screen], ROOM, 0, false);
    expect(spots.length).toBeGreaterThan(0);
    for (const { at } of spots) expect(Math.abs(at.x)).toBeGreaterThan(2.5);
  });

  it('leaves a wall alone if it has no wallpaper', () => {
    expect(clearWall([box(24, 9, 0.5, toon('#ffffff'), 0, 4.5, -9)], ROOM, 0, false)).toEqual([]);
  });
});
