import { HOUSES, HOUSE_YARD } from '@chip-chums/shared';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { OPEN_FRONTS, buildFacades } from './facades';

/** Without a page there's no canvas to paint the banner on. */
const canvas = { getContext: () => new Proxy({}, { get: () => () => ({}), set: () => true }) };
(globalThis as { document?: unknown }).document ??= { createElement: () => ({ ...canvas }) };

describe('the houses and shop fronts in the realistic look', () => {
  const g = buildFacades();
  const kits = g.children.filter((o) => o instanceof THREE.InstancedMesh);

  it('gives every house the full kit', () => {
    const drawn = kits.reduce((sum, k) => sum + (k as THREE.InstancedMesh).count, 0);
    const panes = (kits.at(-1) as THREE.InstancedMesh).count;
    expect((drawn - panes) % HOUSES.length).toBe(0);
    expect(panes).toBeGreaterThan(HOUSES.length * 7);
  });

  it('leaves the way in to every door and garage clear', () => {
    const ray = new THREE.Raycaster();
    g.updateMatrixWorld(true);
    for (const house of HOUSES) {
      const out = new THREE.Vector3(Math.sin(house.rotY), 0, Math.cos(house.rotY));
      for (const at of [house.door, house.garage.door])
        for (const y of [0.6, 1.5]) {
          // From the sidewalk toward the house, stopping short of the door itself.
          const from = new THREE.Vector3(at.x, y, at.z).addScaledVector(out, HOUSE_YARD);
          ray.set(from, out.clone().negate());
          ray.far = HOUSE_YARD - 0.6;
          expect(ray.intersectObjects(kits, false)).toEqual([]);
        }
    }
  });

  it('keeps the open shops apart, to hide while you are in one', () => {
    expect(g.getObjectByName(OPEN_FRONTS)!.children.length).toBeGreaterThan(0);
  });
});
