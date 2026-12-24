import { PAINT_BUNKERS } from '@chip-chums/shared';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { bunkerTargets } from './bunkers';
import { firstHit, splatOn } from './paintSplat';

describe('paint on the bunkers', () => {
  it('lies on the surface it hit, whatever its shape', () => {
    const near = new THREE.Raycaster();
    for (const kind of ['can', 'wedge', 'barrel', 'wall'] as const) {
      const b = PAINT_BUNKERS.find((x) => x.kind === kind)!;
      const targets = bunkerTargets([b]);
      for (let a = 0.1; a < Math.PI * 2; a += 0.7) {
        const out = new THREE.Vector3(Math.sin(a), 0, Math.cos(a));
        const from = new THREE.Vector3(b.x, 0.6, b.z).addScaledVector(out, 6);
        const hit = firstHit(targets, from, out.clone().negate(), 6)!;
        expect(hit).not.toBeNull();
        const splat = splatOn([hit.mesh], hit.point, hit.normal, 0.8)!;
        const p = splat.getAttribute('position');
        const n = splat.getAttribute('normal');
        for (let i = 0; i < p.count; i += 7) {
          // From a little outside, the bunker is right there under the paint.
          const at = new THREE.Vector3().fromBufferAttribute(p, i);
          const normal = new THREE.Vector3().fromBufferAttribute(n, i).normalize();
          at.lerp(new THREE.Vector3(b.x, at.y, b.z), kind === 'wall' ? 0 : 0.01);
          near.set(at.addScaledVector(normal, 0.2), normal.clone().negate());
          const gap = near.intersectObject(hit.mesh)[0]?.distance;
          if (gap !== undefined) expect(Math.abs(gap - 0.2)).toBeLessThan(0.03);
        }
      }
    }
  });

  it('keeps its drips running down upright things', () => {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(4, 4, 1));
    wall.updateMatrixWorld();
    const splat = splatOn(
      [wall],
      new THREE.Vector3(0, 0, 0.5),
      new THREE.Vector3(0, 0, 1),
      1,
      () => 0.5,
    )!;
    const p = splat.getAttribute('position');
    const uv = splat.getAttribute('uv');
    let top = 0;
    let bottom = 0;
    for (let i = 0; i < p.count; i++) {
      if (p.getY(i) > p.getY(top)) top = i;
      if (p.getY(i) < p.getY(bottom)) bottom = i;
    }
    expect(uv.getY(top)).toBeGreaterThan(uv.getY(bottom));
    expect(uv.getY(bottom)).toBeGreaterThanOrEqual(0.5); // one of the shapes that drip
  });
});
