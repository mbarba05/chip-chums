/** The casino's chairs and stools: padded, piped in gold, on turned brass feet. */
import * as THREE from 'three';
import { PALETTE, addMesh, toon } from '../style/toon';

const velvet = toon(PALETTE.velvet);
/** Duller than the gold elsewhere: it's down by the floor, right under the lamps. */
const gold = toon('#e0a030');
const chrome = toon('#c9ccd8');
const cafeRed = toon('#d9344a');

const turned = (points: Array<[number, number]>, around = 20) =>
  new THREE.LatheGeometry(
    points.map(([r, y]) => new THREE.Vector2(r, y)),
    around,
  );

/** A round cushion, plump on top, its middle at y = 0. */
const cushion = (r: number, h: number) =>
  turned(
    [
      [0, -h / 2],
      [r * 0.9, -h / 2],
      [r * 0.98, -h * 0.3],
      [r, 0],
      [r * 0.97, h * 0.28],
      [r * 0.86, h * 0.46],
      [r * 0.5, h * 0.58],
      [0.001, h * 0.6],
    ],
    28,
  );

/** A foot flaring out to the floor, and the post up from it. */
const pedestal = (post: number, foot: number, height: number) =>
  turned([
    [foot, 0],
    [foot, 0.025],
    [foot * 0.8, 0.055],
    [post * 1.5, 0.1],
    [post, 0.16],
    [post, height * 0.55],
    [post * 1.45, height * 0.6],
    [post, height * 0.65],
    [post * 1.1, height * 0.86],
    [post * 2.4, height],
    [0.001, height],
  ]);

/**
 * A padded back that wraps round whoever's sitting: `sweep` radians of a ring about the seat's
 * middle, plump in the middle and rounded off at its ends, lower at the sides.
 */
function wrapped(radius: number, sweep: number, height: number, thick: number, lean: number) {
  const [across, round] = [28, 16];
  const positions: number[] = [];
  const uvs: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= across; i++) {
    const u = (i / across) * 2 - 1;
    const a = u * sweep * 0.5;
    const end = Math.sqrt(Math.max(0.0004, 1 - Math.max(0, (Math.abs(u) - 0.86) / 0.14) ** 2));
    const tall = height * (1 - 0.3 * u * u);
    for (let j = 0; j <= round; j++) {
      const b = (j / round) * Math.PI * 2;
      // A squarish oval: flat front and back, soft edges.
      const soft = (v: number, k: number) => Math.sign(v) * Math.abs(v) ** k;
      const up = 0.5 + 0.5 * soft(Math.sin(b), 0.55) * (0.6 + 0.4 * end);
      const r = radius + soft(Math.cos(b), 0.8) * thick * 0.5 * end + lean * up;
      positions.push(Math.sin(a) * r, up * tall, -Math.cos(a) * r);
      uvs.push(i / across, j / round);
      if (i < across && j < round) {
        const k = i * (round + 1) + j;
        index.push(k, k + 1, k + round + 1, k + 1, k + round + 2, k + round + 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** Metal piping round the edge of a round seat. */
function piping(parent: THREE.Object3D, r: number, y: number, metal = gold): void {
  addMesh(parent, new THREE.TorusGeometry(r, 0.018, 6, 32), metal, { y }).rotation.x = Math.PI / 2;
}

/** A chair at a card table, facing +z. */
export function tableChair(): THREE.Group {
  const g = new THREE.Group();
  addMesh(g, pedestal(0.055, 0.3, 0.55), gold, {});
  addMesh(g, cushion(0.41, 0.2), velvet, { y: 0.65 });
  piping(g, 0.405, 0.575);
  addMesh(g, wrapped(0.36, 2.5, 0.82, 0.13, 0.07), velvet, { y: 0.68 });
  // Buttons, pulling in the padding.
  for (const [a, y] of [
    [-0.5, 1.2],
    [0, 1.2],
    [0.5, 1.2],
    [-0.25, 1.02],
    [0.25, 1.02],
  ] as const)
    addMesh(g, new THREE.SphereGeometry(0.02, 8, 6), gold, {
      x: Math.sin(a) * 0.325,
      y,
      z: -Math.cos(a) * 0.325,
    });
  return g;
}

/** A stool at the bar. */
export function barStool(): THREE.Group {
  const g = new THREE.Group();
  addMesh(g, pedestal(0.045, 0.27, 0.78), gold, {});
  addMesh(g, cushion(0.31, 0.17), velvet, { y: 0.835 });
  piping(g, 0.305, 0.775);
  // Somewhere for your feet.
  addMesh(g, new THREE.TorusGeometry(0.19, 0.016, 6, 24), gold, { y: 0.3 }).rotation.x =
    Math.PI / 2;
  for (const a of [0, Math.PI / 2]) {
    const spoke = addMesh(g, new THREE.CylinderGeometry(0.012, 0.012, 0.38, 6), gold, { y: 0.3 });
    spoke.rotation.set(0, a, Math.PI / 2, 'YXZ');
  }
  return g;
}

/** A café chair in the food court, facing +z. */
export function cafeChair(): THREE.Group {
  const g = new THREE.Group();
  addMesh(g, cushion(0.32, 0.1), cafeRed, { y: 0.5 });
  piping(g, 0.315, 0.46, chrome);
  addMesh(g, wrapped(0.3, 1.9, 0.34, 0.06, 0.05), cafeRed, { y: 0.78 });
  for (const [x, z] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ] as const) {
    // Legs splay out a little; the back pair's posts carry on up to the back.
    const leg = addMesh(g, new THREE.CylinderGeometry(0.02, 0.016, 0.5, 8), chrome, {
      x: x * 0.235,
      y: 0.24,
      z: z * 0.235,
    });
    leg.rotation.set(-z * 0.1, 0, x * 0.1);
    if (z < 0)
      addMesh(g, new THREE.CylinderGeometry(0.018, 0.018, 0.42, 8), chrome, {
        x: x * 0.215,
        y: 0.68,
        z: -0.25,
      });
  }
  return g;
}
