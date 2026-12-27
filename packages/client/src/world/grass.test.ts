import { CAR_OBSTACLES, CASINO_FLOOR, SIGN_POSTS, onGrass } from '@chip-chums/shared';
import * as THREE from 'three';
import { expect, it } from 'vitest';
import { buildOutskirts } from './outskirts';
import { buildSpeedway } from './speedway';
import { buildStreetThings } from './streetThings';
import { buildTown } from './town';

/** Without a page there's no canvas to paint signs and streaks on. */
const paint = (): unknown =>
  new Proxy(function () {}, {
    get: (_, k) => (k === 'width' ? 8 : paint()),
    apply: () => paint(),
    set: () => true,
  });
(globalThis as { document?: unknown }).document ??= {
  createElement: () => ({ getContext: () => paint() }),
};

it('leaves nothing standing on the grass that a car would drive through', () => {
  const inTheWay = new Map<string, string>();
  const [a, b, c, p] = Array.from({ length: 4 }, () => new THREE.Vector3()) as [
    THREE.Vector3,
    THREE.Vector3,
    THREE.Vector3,
    THREE.Vector3,
  ];
  const at = new THREE.Matrix4();
  const check = (g: THREE.BufferGeometry, m: THREE.Matrix4) => {
    const pos = g.getAttribute('position');
    const n = g.index?.count ?? pos.count;
    const v = (i: number) => g.index?.getX(i) ?? i;
    for (let i = 0; i + 2 < n; i += 3) {
      a.fromBufferAttribute(pos, v(i)).applyMatrix4(m);
      b.fromBufferAttribute(pos, v(i + 1)).applyMatrix4(m);
      c.fromBufferAttribute(pos, v(i + 2)).applyMatrix4(m);
      // Between a bumper's height and a roof's.
      if (Math.max(a.y, b.y, c.y) < 0.35 || Math.min(a.y, b.y, c.y) > 1.7) continue;
      const parts = Math.min(40, Math.ceil(Math.max(a.distanceTo(b), a.distanceTo(c)) / 0.5));
      for (let s = 0; s <= parts; s++)
        for (let t = 0; t <= parts - s; t++) {
          p.copy(a)
            .addScaledVector(b, s / parts)
            .addScaledVector(a, -s / parts)
            .addScaledVector(c, t / parts)
            .addScaledVector(a, -t / parts);
          if (p.y < 0.35 || p.y > 1.7 || !onGrass(p.x, p.z)) continue;
          if (
            [...CAR_OBSTACLES, ...SIGN_POSTS].some(
              (o) => Math.hypot(p.x - o.x, p.z - o.z) < o.r + 0.6,
            )
          )
            continue;
          // (One for every few meters, so a failure's short enough to read.)
          const spot = `${Math.round(p.x / 4)}, ${Math.round(p.z / 4)}`;
          if (!inTheWay.has(spot))
            inTheWay.set(spot, [p.x, p.y, p.z].map((n) => n.toFixed(1)).join());
        }
    }
  };
  for (const root of [
    buildTown(CASINO_FLOOR).root,
    buildOutskirts().root,
    buildStreetThings().root,
    buildSpeedway().root,
  ]) {
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      if (o instanceof THREE.InstancedMesh)
        for (let i = 0; i < o.count; i++) {
          o.getMatrixAt(i, at);
          check(o.geometry, at.premultiply(o.matrixWorld));
        }
      else if (o instanceof THREE.Mesh) check(o.geometry, o.matrixWorld);
    });
  }
  expect([...inTheWay.values()].sort()).toEqual([]);
});
