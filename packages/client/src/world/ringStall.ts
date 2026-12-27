/** The ring toss stall on the pier: open at the front, with a shelf for each row of bottles. */
import { RING_ROWS, RING_STALL, ringBottles } from '@chip-chums/shared';
import * as THREE from 'three';
import { addMesh, noOutline, toon } from '../style/toon';
import { board } from './signBoard';

const { x: X, front, wide, deep } = RING_STALL;

/** A bottle's outline, spun round: narrow at the neck, where the ring goes. */
export const BOTTLE = { high: 0.52, neck: 0.36 };
export const bottleShape = () =>
  new THREE.LatheGeometry(
    [
      [0, 0],
      [0.1, 0],
      [0.105, 0.22],
      [0.04, 0.34],
      [0.035, 0.5],
      [0.05, 0.5],
      [0.05, BOTTLE.high],
      [0, BOTTLE.high],
    ].map(([r, y]) => new THREE.Vector2(r, y)),
    12,
  );

export const bottlePlace = (b: { u: number; d: number; row: 0 | 1 | 2 }) => ({
  // (Looking into the stall, along +z, right is -x.)
  x: X - b.u,
  y: RING_ROWS[b.row].y,
  z: front + b.d,
});

export function addRingStall(g: THREE.Group): void {
  const cream = toon('#fff1d6');
  const blue = toon('#4b8bff');
  const cloth = toon('#1f4f7a');
  const mid = front + deep / 2;
  const box = (
    m: THREE.Material,
    [w, h, d]: [number, number, number],
    at: { x: number; y: number; z: number },
  ) => addMesh(g, new THREE.BoxGeometry(w, h, d), m, at);
  // Back, sides, roof and the counter.
  box(cream, [wide, 3, 0.12], { x: X, y: 1.5, z: front + deep });
  for (const s of [-1, 1]) {
    box(cream, [0.12, 3, deep], { x: X + (s * wide) / 2, y: 1.5, z: mid });
    box(blue, [0.16, 3, 0.16], { x: X + (s * wide) / 2, y: 1.5, z: front });
  }
  box(blue, [wide + 0.3, 0.12, deep + 0.3], { x: X, y: 3.05, z: mid });
  box(cream, [wide - 0.1, 0.9, 0.1], { x: X, y: 0.45, z: front + 0.05 });
  box(blue, [wide, 0.08, 0.42], { x: X, y: 0.92, z: front + 0.1 });
  // Shelves, each higher than the one before.
  RING_ROWS.forEach(({ d, y }, i) => {
    const depth = i === 2 ? deep - d + 0.3 : 0.72;
    box(cloth, [wide - 0.14, y, depth], { x: X, y: y / 2, z: front + d - 0.34 + depth / 2 });
  });
  // The striped awning, and the name over it.
  for (let i = 0; i < 8; i++) {
    const strip = box(i % 2 ? cream : blue, [(wide + 0.4) / 8, 0.08, 1.1], {
      x: X - (wide + 0.4) / 2 + ((i + 0.5) * (wide + 0.4)) / 8,
      y: 2.95,
      z: front - 0.4,
    });
    strip.rotation.x = -0.32;
  }
  addMesh(
    g,
    new THREE.PlaneGeometry(4.2, 0.84),
    noOutline(new THREE.MeshBasicMaterial({ map: board('RING TOSS', '#4b8bff', 512, 102) })),
    { x: X, y: 3.6, z: front - 0.12 },
  ).rotation.y = Math.PI;
  box(blue, [4.3, 0.94, 0.1], { x: X, y: 3.6, z: front - 0.05 });
  // Lit up inside, and the prizes along the back wall.
  const glow = noOutline(new THREE.MeshBasicMaterial({ color: '#ffe9b0' }));
  for (let i = 0; i < 7; i++)
    addMesh(g, new THREE.SphereGeometry(0.07, 8, 6), glow, {
      x: X - 1.8 + i * 0.6,
      y: 2.9,
      z: front + 0.12,
    }).castShadow = false;
  for (const [dx, color] of [
    [-1.4, '#ff9fc6'],
    [0, '#c78a4b'],
    [1.4, '#8fd0ff'],
  ] as const)
    addPlush(g, color, { x: X + dx, y: 2.02, z: front + deep - 0.42 }, 0.62, Math.PI);
  // The bottles that stay put (the gold one moves about: see ringToss.ts).
  const shape = bottleShape();
  const glass = [toon('#3fae6a'), toon('#d9563f')];
  for (const b of ringBottles(0).filter((o) => o.row < 2))
    addMesh(g, shape, glass[b.row]!, bottlePlace(b));
}

/** A sitting teddy bear, `size` times about a meter tall. */
function addPlush(
  g: THREE.Object3D,
  color: string,
  at: { x: number; y: number; z: number },
  size: number,
  rotY: number,
): void {
  const root = new THREE.Group();
  root.position.set(at.x, at.y, at.z);
  root.rotation.y = rotY;
  root.scale.setScalar(size);
  g.add(root);
  const fur = toon(color);
  const pale = toon('#fff1d6');
  const dark = toon('#2a1838');
  const ball = (m: THREE.Material, r: number, x: number, y: number, z: number) =>
    addMesh(root, new THREE.SphereGeometry(r, 14, 10), m, { x, y, z });
  ball(fur, 0.32, 0, 0.32, 0);
  ball(pale, 0.22, 0, 0.32, 0.14);
  ball(fur, 0.27, 0, 0.78, 0.02);
  ball(pale, 0.12, 0, 0.72, 0.22);
  ball(dark, 0.04, 0, 0.76, 0.33);
  for (const s of [-1, 1]) {
    ball(fur, 0.1, s * 0.21, 1, 0);
    ball(dark, 0.035, s * 0.1, 0.84, 0.25);
    ball(fur, 0.13, s * 0.33, 0.42, 0.1);
    ball(fur, 0.15, s * 0.22, 0.12, 0.28);
    ball(pale, 0.08, s * 0.22, 0.12, 0.38);
  }
}
