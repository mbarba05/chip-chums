import { roulette } from '@chip-chums/shared';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { pocketCanvasAngle, pocketLocal } from './rouletteWheel';

describe('pocket positions', () => {
  it('follow the real wheel order, clockwise from 0', () => {
    expect(pocketCanvasAngle(0)).toBeCloseTo(Math.PI / 37);
    expect(pocketCanvasAngle(32)).toBeGreaterThan(pocketCanvasAngle(0));
    expect(() => pocketCanvasAngle(37)).toThrow();
  });

  it('land on the texture spot three.js maps to that position', () => {
    // Use the real cylinder: every top-cap vertex's uv must match the canvas
    // point our formula says sits at that vertex's x/z.
    const geo = new THREE.CylinderGeometry(1, 1, 0.1, 37);
    const pos = geo.getAttribute('position');
    const uv = geo.getAttribute('uv');
    const topCap = geo.groups[1]!;
    const index = geo.getIndex()!;
    let checked = 0;
    for (let k = topCap.start; k < topCap.start + topCap.count; k++) {
      const i = index.getX(k);
      const x = pos.getX(i);
      const z = pos.getZ(i);
      if (Math.hypot(x, z) < 0.5) continue; // the centre vertices
      // Inverse of pocketLocal: canvas angle a with (x, z) = (−sin a, cos a).
      const a = Math.atan2(-x, z);
      expect(uv.getX(i)).toBeCloseTo(0.5 + 0.5 * Math.cos(a), 5);
      expect(uv.getY(i)).toBeCloseTo(0.5 - 0.5 * Math.sin(a), 5);
      checked++;
    }
    expect(checked).toBeGreaterThan(30);
  });

  it('spreads every pocket evenly around the wheel', () => {
    const points = roulette.WHEEL_ORDER.map((n) => pocketLocal(n, 1));
    for (const p of points) expect(Math.hypot(p.x, p.z)).toBeCloseTo(1);
    const gap = Math.hypot(points[0]!.x - points[1]!.x, points[0]!.z - points[1]!.z);
    expect(gap).toBeCloseTo(2 * Math.sin(Math.PI / 37));
  });
});
