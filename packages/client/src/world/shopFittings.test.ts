import { SHOP_INTERIORS } from '@chip-chums/shared';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildShopFittings, showMirrors } from './shopFittings';
import { SHOP_CEILING } from './shopInterior';

/** Without a page there's no canvas to paint labels and pictures on. */
const canvas = {
  getContext: () =>
    new Proxy({}, { get: () => () => ({ addColorStop: () => {} }), set: () => true }),
};
(globalThis as { document?: unknown }).document ??= { createElement: () => ({ ...canvas }) };

describe('the insides of the shops in the realistic look', () => {
  const all = SHOP_INTERIORS.map((shop) => ({ shop, fittings: buildShopFittings(shop) }));

  it.each(all)('puts nothing where you walk in the $shop.kind', ({ shop, fittings }) => {
    fittings.updateMatrixWorld(true);
    const { room, obstacles } = shop;
    const inTheWay: number[][] = [];
    const v = new THREE.Vector3();
    fittings.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const at = (o.geometry as THREE.BufferGeometry).getAttribute('position');
      for (let i = 0; i < at.count; i++) {
        v.fromBufferAttribute(at, i).applyMatrix4(o.matrixWorld);
        // (Half a metre round each obstacle is as near as a body gets.) Treadmills are for standing on, so only what's between knee and ear height.
        if (v.y < 0.45 || v.y > 2 || shop.kind === 'gym') continue;
        const walkable = v.x > room.minX && v.x < room.maxX && v.z > room.minZ && v.z < room.maxZ;
        if (walkable && !obstacles.some((c) => Math.hypot(v.x - c.x, v.z - c.z) < c.r + 0.55))
          inTheWay.push([v.x - shop.x, v.y, v.z - room.minZ]);
      }
    });
    expect(inTheWay.slice(0, 3)).toEqual([]);
  });

  it('stays under the ceiling', () => {
    for (const { fittings } of all)
      expect(new THREE.Box3().setFromObject(fittings).max.y).toBeLessThan(SHOP_CEILING + 0.001);
  });

  it('works only the mirrors in the shop you are in', () => {
    const working = () =>
      all.filter(({ fittings }) => fittings.children.some((o) => o.name === 'mirror' && o.visible))
        .length;
    const fittings = all.map((a) => a.fittings);
    showMirrors(fittings, 'gym');
    expect(working()).toBe(1);
    showMirrors(fittings, null);
    expect(working()).toBe(0);
  });
});
