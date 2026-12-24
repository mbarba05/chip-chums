import { CASINO_FLOOR, PARK, POST_OFFICE_BAY, POST_OFFICE_YARD } from '@chip-chums/shared';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildLandmarks } from './landmarks';

/** Without a page there's no canvas to paint signs and streaks on. */
const canvas = {
  getContext: () => new Proxy({}, { get: () => () => ({}), set: () => true }),
};
(globalThis as { document?: unknown }).document ??= { createElement: () => ({ ...canvas }) };

describe('the post office, park and shop backs in the realistic look', () => {
  const g = buildLandmarks();
  g.updateMatrixWorld(true);

  it('puts nothing new where you walk', () => {
    const inTheWay = new Set<string>();
    const v = new THREE.Vector3();
    g.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || o instanceof THREE.InstancedMesh) return;
      const at = (o.geometry as THREE.BufferGeometry).getAttribute('position');
      for (let i = 0; i < at.count; i++) {
        v.fromBufferAttribute(at, i).applyMatrix4(o.matrixWorld);
        if (v.y < 0.45 || v.y > 2) continue; // flowers and steps; signs and flags
        // A body stays about this far inside an area's edge, and out of what stands in it.
        const edge = 0.45;
        const open = [PARK, POST_OFFICE_YARD, POST_OFFICE_BAY].some(
          (r) =>
            v.x > r.minX + edge &&
            v.x < r.maxX - edge &&
            v.z > r.minZ + edge &&
            v.z < r.maxZ - edge,
        );
        if (!open) continue;
        const solid = CASINO_FLOOR.obstacles.some(
          (c) => !c.level && Math.hypot(v.x - c.x, v.z - c.z) < c.r + 0.5,
        );
        // (You could always walk through the mailbox.)
        const mailbox = Math.hypot(v.x - 8.6, v.z - 99.4) < 0.6;
        if (!solid && !mailbox) inTheWay.add(`${v.x.toFixed(1)}, ${v.z.toFixed(1)}`);
      }
    });
    expect([...inTheWay]).toEqual([]);
  });

  it('is drawn in few pieces', () => {
    let meshes = 0;
    g.traverse((o) => void (meshes += o instanceof THREE.Mesh ? 1 : 0));
    expect(meshes).toBeLessThan(40);
  });
});
