/**
 * The grand old tree in Chip Park, with the heart cut in it (see carving.ts): twice the size of
 * any other, in pink blossom all year, with heart lanterns in its branches, little lights wound
 * round its trunk, and flowers at its foot. Each look has its own bark and blossom; the rest is
 * the same in both.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { finish, plant } from '../style/finish';
import { seeded } from '../style/kit';
import { mergeStatic } from '../style/merge';
import { addMesh, noOutline, toon } from '../style/toon';
import { HEART_SPAN, HEART_TREE, buildCarving } from './carving';

/** How thick the trunk is, this far up. (Straight-sided where the heart is.) */
const TRUNK: ReadonlyArray<readonly [radius: number, y: number]> = [
  [1.7, 0],
  [1.32, 0.25],
  [1.1, 0.6],
  [1, 1],
  [0.88, 2.7],
  [0.84, 3.6],
  [0.95, 4.4],
  [0.6, 5],
];
const trunkAt = (y: number): number => {
  const i = Math.max(
    1,
    TRUNK.findIndex((p) => p[1] >= y),
  );
  const [r0, y0] = TRUNK[i - 1]!;
  const [r1, y1] = TRUNK[i]!;
  return r0 + ((r1 - r0) * (y - y0)) / (y1 - y0);
};

/** Clumps of blossom: where, and how big. */
export const CLUMPS = (() => {
  const random = seeded(31);
  const clumps: Array<{ at: THREE.Vector3; r: number }> = [];
  for (const [count, out, y, r] of [
    [8, 3.9, 5.9, 1.75],
    [6, 2.6, 7.4, 1.9],
    [3, 1.1, 8.8, 1.8],
  ] as const)
    for (let i = 0; i < count; i++) {
      const a = ((i + random() * 0.4) / count) * Math.PI * 2;
      clumps.push({
        at: new THREE.Vector3(Math.sin(a) * out, y + (random() - 0.5) * 0.7, Math.cos(a) * out),
        r: r * (0.9 + random() * 0.25),
      });
    }
  return clumps;
})();

/** Trunk, roots and limbs, standing at the origin. */
export function grandWood(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [
    new THREE.LatheGeometry(
      TRUNK.map(([r, y]) => new THREE.Vector2(r, y)),
      28,
    ),
  ];
  const tube = (points: Array<[number, number, number]>, from: number, to: number) => {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
    const g = new THREE.TubeGeometry(curve, 10, 1, 8);
    // Thinner toward its end.
    const p = g.attributes.position as THREE.BufferAttribute;
    const middle = new THREE.Vector3();
    for (let i = 0; i <= 10; i++) {
      curve.getPointAt(i / 10, middle);
      const r = from + ((to - from) * i) / 10;
      for (let j = 0; j <= 8; j++) {
        const v = i * 9 + j;
        p.setXYZ(
          v,
          middle.x + (p.getX(v) - middle.x) * r,
          middle.y + (p.getY(v) - middle.y) * r,
          middle.z + (p.getZ(v) - middle.z) * r,
        );
      }
    }
    g.computeVertexNormals();
    parts.push(g);
  };
  // Roots, humping out of the grass: none in front of the heart (which faces -z).
  for (const a of [-2.1, -1.35, -0.55, 0.25, 1.05, 2]) {
    const [s, c] = [Math.sin(a), Math.cos(a)];
    tube(
      [
        [s * 0.8, 0.75, c * 0.8],
        [s * 1.6, 0.25, c * 1.6],
        [s * 2.5, -0.12, c * 2.5],
      ],
      0.42,
      0.1,
    );
  }
  for (const { at } of CLUMPS.slice(0, 14))
    tube(
      [
        [at.x * 0.1, 4, at.z * 0.1],
        [at.x * 0.45, 4.9, at.z * 0.45],
        [at.x * 0.95, at.y, at.z * 0.95],
      ],
      0.36,
      0.12,
    );
  return mergeGeometries(parts.map((g) => (g.deleteAttribute('uv'), g.toNonIndexed())))!;
}

/** The heart, wrapped round the trunk. */
export function grandCarving(material: THREE.Material): THREE.Mesh {
  const heart = buildCarving(trunkAt(HEART_SPAN[0]), trunkAt(HEART_SPAN[1]), material);
  heart.position.set(HEART_TREE.x, 0, HEART_TREE.z);
  return heart;
}

const heartShape = (size: number): THREE.BufferGeometry => {
  const s = new THREE.Shape();
  s.moveTo(0, -0.5);
  s.bezierCurveTo(-0.9, 0.05, -0.55, 0.62, -0.2, 0.55);
  s.bezierCurveTo(-0.08, 0.52, 0, 0.42, 0, 0.32);
  s.bezierCurveTo(0, 0.42, 0.08, 0.52, 0.2, 0.55);
  s.bezierCurveTo(0.55, 0.62, 0.9, 0.05, 0, -0.5);
  return new THREE.ExtrudeGeometry(s, {
    depth: 0.18,
    bevelEnabled: true,
    bevelSize: 0.07,
    bevelThickness: 0.07,
    bevelSegments: 2,
    curveSegments: 8,
  })
    .translate(0, 0, -0.09)
    .scale(size, size, size);
};
const glow = (color: string) => noOutline(new THREE.MeshBasicMaterial({ color }));

/** The whole tree. */
export function addGrandTree(g: THREE.Group): void {
  const root = new THREE.Group();
  root.name = 'grand-tree';
  root.position.set(HEART_TREE.x, 0, HEART_TREE.z);
  const random = seeded(47);

  // The cartoon look's wood and blossom (for the realistic one's, see realPlants.ts).
  const wood = addMesh(root, grandWood(), finish(toon('#7a4a34'), 'hidden'));
  plant(wood, 'tree', 0);
  const pinks = ['#ff9ec7', '#ffb7d5', '#ff86b6'].map((c) => finish(toon(c), 'hidden'));
  CLUMPS.forEach(({ at, r }, i) => {
    const puff = addMesh(root, new THREE.IcosahedronGeometry(r, 1), pinks[i % 3]!, at);
    puff.rotation.set(random() * 6, random() * 6, 0);
    puff.scale.y = 0.82;
  });

  // Heart lanterns, hung at all heights.
  const string = noOutline(toon('#4a3a55'));
  const lit = ['#ff6f9f', '#ffd27a', '#ff9ec7'].map(glow);
  for (let i = 0; i < 13; i++) {
    const a = ((i + 0.5) / 13) * Math.PI * 2;
    const out = 2.5 + (i % 3) * 0.75;
    const [x, z] = [Math.sin(a) * out, Math.cos(a) * out];
    const y = 3.1 + ((i * 5) % 7) * 0.17;
    addMesh(root, new THREE.BoxGeometry(0.02, 5.4 - y, 0.02), string, {
      x,
      y: (5.4 + y) / 2 + 0.1,
      z,
    }).castShadow = false;
    const lantern = addMesh(root, heartShape(0.34), lit[i % 3]!, { x, y, z });
    lantern.rotation.y = a;
    lantern.castShadow = false;
  }

  // Little lights, wound up the trunk above the heart.
  const bulb = new THREE.SphereGeometry(0.05, 6, 5);
  const warm = glow('#ffe7a8');
  const from = HEART_SPAN[1] + 0.12;
  for (let i = 0; i < 56; i++) {
    const t = i / 55;
    const y = from + t * (4.5 - from);
    const a = t * Math.PI * 2 * 3.5;
    const r = trunkAt(y) + 0.04;
    const light = addMesh(root, bulb, warm, { x: Math.sin(a) * r, y, z: Math.cos(a) * r });
    light.castShadow = false;
  }

  // Flowers round its foot, thick at the sides, and open at the front to walk up.
  const stem = finish(toon('#3f9a55'), 'leaves');
  const petals = ['#ff5c8a', '#ffffff', '#ffd84d', '#c78bff', '#ff9ec7'].map((c) => toon(c));
  const middle = toon('#ffc83d');
  for (let i = 0; i < 120; i++) {
    const a = random() * Math.PI * 2;
    if (Math.abs(a - Math.PI) < 0.62) continue;
    const out = 1.95 + random() * 0.95;
    const tall = 0.16 + random() * 0.2;
    const at = { x: Math.sin(a) * out, z: Math.cos(a) * out };
    addMesh(root, new THREE.CylinderGeometry(0.012, 0.016, tall, 4), stem, { ...at, y: tall / 2 });
    const bloom = new THREE.SphereGeometry(0.075, 7, 4).scale(1, 0.45, 1);
    addMesh(root, bloom, noOutline(petals[i % 5]!), { ...at, y: tall });
    addMesh(root, new THREE.SphereGeometry(0.03, 5, 4), noOutline(middle), {
      ...at,
      y: tall + 0.03,
    });
  }
  // Fallen blossom on the grass.
  const fallen = noOutline(toon('#ffb7d5', { side: THREE.DoubleSide }));
  for (let i = 0; i < 170; i++) {
    const a = random() * Math.PI * 2;
    const out = 1.8 + Math.sqrt(random()) * 4;
    const petal = addMesh(root, new THREE.CircleGeometry(0.05 + random() * 0.04, 5), fallen, {
      x: Math.sin(a) * out,
      y: 0.035 + random() * 0.02,
      z: Math.cos(a) * out,
    });
    petal.rotation.set(-Math.PI / 2 + (random() - 0.5) * 0.5, 0, random() * 6);
    petal.castShadow = false;
  }
  mergeStatic(root);
  g.add(root);

  // The heart itself (the realistic look carves its own bark).
  const heart = grandCarving(finish(toon('#ffffff'), 'hidden'));
  noOutline(heart.material as THREE.Material);
  heart.userData.dynamic = true; // (merging would lose how it's laid over the bark)
  g.add(heart);
}

/** Blossom drifting down round it, for whoever's near. */
export class FallingBlossom {
  readonly mesh: THREE.InstancedMesh;
  private readonly petals = Array.from({ length: 70 }, () => ({
    a: Math.random() * Math.PI * 2,
    out: Math.sqrt(Math.random()) * 5,
    from: Math.random(),
    seconds: 7 + Math.random() * 6,
    turn: Math.random() * 6,
  }));
  private readonly at = new THREE.Object3D();

  constructor() {
    const material = noOutline(
      new THREE.MeshBasicMaterial({ color: '#ffc2dc', side: THREE.DoubleSide }),
    );
    this.mesh = new THREE.InstancedMesh(new THREE.CircleGeometry(0.065, 5), material, 70);
    this.mesh.name = 'falling-blossom';
    this.mesh.position.set(HEART_TREE.x, 0, HEART_TREE.z);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  /** `night` (0 to 1) dims them. */
  update(time: number, you: { x: number; z: number }, night: number): void {
    this.mesh.visible = Math.hypot(you.x - HEART_TREE.x, you.z - HEART_TREE.z) < 45;
    if (!this.mesh.visible) return;
    (this.mesh.material as THREE.MeshBasicMaterial).color
      .set('#ffc2dc')
      .multiplyScalar(1 - 0.55 * night);
    this.petals.forEach((p, i) => {
      const t = (time / p.seconds + p.from) % 1;
      const sway = Math.sin(time * 1.3 + p.turn) * 0.35;
      this.at.position.set(
        Math.sin(p.a) * p.out + sway + t * 0.8,
        (1 - t) * 5.6 + 0.05,
        Math.cos(p.a) * p.out + sway * 0.5,
      );
      this.at.rotation.set(time * 1.7 + p.turn, time + p.turn, 0);
      this.at.updateMatrix();
      this.mesh.setMatrixAt(i, this.at.matrix);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
