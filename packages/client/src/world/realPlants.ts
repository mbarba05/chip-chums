/** Palm trees and leafy hedges for the realistic look: leaf pictures on bent cards, instanced. */
import * as THREE from 'three';
import { HEART_TREE } from './carving';
import { CLUMPS, grandCarving, grandWood } from './grandTree';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { canvasTexture, noOutline } from '../style/toon';
import type { PlantSpot } from '../style/finish';
import { plain } from '../style/realMaterials';

/** The same plants every time. */
function random(seed: number): () => number {
  return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
}

const leafy = (map: THREE.Texture) =>
  noOutline(
    new THREE.MeshStandardMaterial({
      map,
      alphaTest: 0.4,
      alphaToCoverage: true, // soft leaf edges, that don't sparkle as you walk
      side: THREE.DoubleSide,
      roughness: 0.65,
    }),
  );

/** A palm frond: thin leaflets either side of a stem running up the picture. */
function frondTexture(): THREE.CanvasTexture {
  return canvasTexture(256, 512, (c, w, h) => {
    const rand = random(11);
    c.lineCap = 'round';
    for (let i = 0; i < 74; i++) {
      const t = i / 74;
      const y = h - 14 - t * (h - 50);
      const reach = w * 0.47 * Math.sin(Math.PI * (0.16 + 0.8 * t)) ** 0.7;
      for (const side of [-1, 1]) {
        c.strokeStyle = `hsl(${88 + rand() * 26}, ${38 + rand() * 18}%, ${20 + rand() * 17}%)`;
        c.lineWidth = 5 + rand() * 2;
        c.beginPath();
        c.moveTo(w / 2, y);
        c.quadraticCurveTo(
          w / 2 + side * reach * 0.6,
          y - 26,
          w / 2 + side * reach,
          y - 14 + rand() * 12,
        );
        c.stroke();
      }
    }
    c.strokeStyle = '#7c8443';
    c.lineWidth = 7;
    c.beginPath();
    c.moveTo(w / 2, h);
    c.lineTo(w / 2, 24);
    c.stroke();
  });
}

/** Leaves: green ones, or pink blossom. */
function leafTexture(blossom = false): THREE.CanvasTexture {
  return canvasTexture(256, 256, (c, w, h) => {
    const rand = random(5);
    for (let i = 0; i < 150; i++) {
      const a = rand() * Math.PI * 2;
      const d = Math.sqrt(rand()) * w * 0.4;
      c.save();
      c.translate(w / 2 + Math.cos(a) * d, h / 2 + Math.sin(a) * d);
      c.rotate(rand() * 7);
      c.fillStyle = blossom
        ? `hsl(${333 + rand() * 14}, ${55 + rand() * 25}%, ${62 + rand() * 24}%)`
        : `hsl(${95 + rand() * 30}, ${32 + rand() * 20}%, ${15 + rand() * 20}%)`;
      c.beginPath();
      c.ellipse(0, 0, blossom ? 11 : 13, blossom ? 8 : 6, 0, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }
  });
}

const leaves = (() => {
  let t: THREE.Texture | null = null;
  return () => (t ??= leafTexture());
})();

const TRUNK = 6.6;

function palmCrown(): THREE.BufferGeometry {
  const rand = random(23);
  const fronds: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 26; i++) {
    const long = 2.7 + rand() * 0.7;
    // The young ones stand up; the old ones hang.
    const lift = 1.15 - (i / 26) * 1.55;
    const g = new THREE.PlaneGeometry(1.15, long, 2, 9).translate(0, long / 2, 0);
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let v = 0; v < p.count; v++) {
      const s = p.getY(v);
      const angle = lift - (s / long) * 0.75; // the frond droops along its length
      const x = p.getX(v);
      p.setXYZ(v, x, Math.sin(angle) * s - Math.abs(x) * 0.45, Math.cos(angle) * s);
    }
    g.computeVertexNormals();
    g.rotateY(i * 2.399 + rand() * 0.3);
    fronds.push(g);
  }
  return mergeGeometries(fronds)!.translate(0.55, TRUNK, 0);
}

/** A leaning trunk, ringed and flared at the foot. */
function palmTrunk(tall = TRUNK): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(0.13, 0.17, tall, 12, 46).translate(0, tall / 2, 0);
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let v = 0; v < p.count; v++) {
    const y = p.getY(v);
    const t = y / tall;
    const ring = 1 + 0.09 * (Math.round(t * 46) % 2) + 0.7 * Math.exp(-y * 3);
    p.setX(v, p.getX(v) * ring + 0.55 * t * t);
    p.setZ(v, p.getZ(v) * ring);
  }
  g.computeVertexNormals();
  return g;
}

/** Put copies of a plant (its trunk and its leaves) at each spot, each turned and sized its own way. */
function grow(
  spots: PlantSpot[],
  parts: Array<readonly [THREE.BufferGeometry, THREE.Material]>,
): THREE.Group {
  const group = new THREE.Group();
  const rand = random(41);
  const at = spots.map(({ x, y, z }) => {
    const size = 0.9 + rand() * 0.35;
    return new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rand() * 7),
      new THREE.Vector3(size, size, size),
    );
  });
  for (const [geometry, material] of parts) {
    const m = new THREE.InstancedMesh(geometry, material, at.length);
    at.forEach((matrix, i) => m.setMatrixAt(i, matrix));
    m.castShadow = m.receiveShadow = true;
    group.add(m);
  }
  return group;
}

/** A clipped hedge: leaf cards packed over each bush of the old one. */
export function buildHedges(spots: PlantSpot[]): THREE.InstancedMesh {
  const rand = random(77);
  const cards: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 30; i++) {
    const g = new THREE.PlaneGeometry(0.62, 0.62);
    const out = new THREE.Vector3(rand() * 2 - 1, rand() * 1.2 - 0.2, rand() * 2 - 1).normalize();
    g.lookAt(out);
    g.rotateY(rand() - 0.5);
    g.translate(out.x * 0.6, 0.55 + THREE.MathUtils.clamp(out.y, -0.4, 0.6) * 0.75, out.z * 0.42);
    // Lit as one rounded bush, not as separate cards.
    const n = g.attributes.normal as THREE.BufferAttribute;
    for (let v = 0; v < n.count; v++) n.setXYZ(v, out.x, out.y, out.z);
    cards.push(g);
  }
  // In a pot, three clumps make one full round plant; in a hedge, neighbors fill the gaps.
  const clumps = spots.flatMap(({ kind, x, y, z }) =>
    kind === 'potted'
      ? [
          [0, -0.15, 1],
          [1.6, 0, 0.95],
          [0.8, 0.4, 0.8],
        ].map(([turn, up, size]) =>
          new THREE.Matrix4()
            .makeRotationY(turn!)
            .scale(new THREE.Vector3(size, size, size))
            .setPosition(x, y + up!, z),
        )
      : [new THREE.Matrix4().setPosition(x, y, z)],
  );
  const mesh = new THREE.InstancedMesh(mergeGeometries(cards)!, leafy(leaves()), clumps.length);
  clumps.forEach((m, i) => mesh.setMatrixAt(i, m));
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

export const buildPalms = (spots: PlantSpot[]) =>
  grow(spots, [
    [palmTrunk(), plain('#6f5d49', 0.95)],
    [palmCrown(), leafy(frondTexture())],
  ]);

/** The tall skinny ones along Main Street. */
export const buildStreetPalms = (spots: PlantSpot[]) =>
  grow(spots, [
    [palmTrunk(STREET_TRUNK), plain('#75634e', 0.95)],
    [
      palmCrown().translate(0, -TRUNK, 0).scale(0.92, 0.92, 0.92).translate(0, STREET_TRUNK, 0),
      leafy(frondTexture()),
    ],
  ]);
const STREET_TRUNK = 11.4;

/** The grand old tree in the park, in blossom (see grandTree.ts). */
function buildGrandTree(): THREE.Group {
  const rand = random(17);
  const group = new THREE.Group();
  const cards: THREE.BufferGeometry[] = [];
  const middle = new THREE.Vector3(0, 6.4, 0);
  for (const { at, r } of CLUMPS)
    for (let i = 0; i < 30; i++) {
      const out = new THREE.Vector3(rand() * 2 - 1, rand() * 2 - 1, rand() * 2 - 1).normalize();
      const card = new THREE.PlaneGeometry(1.5, 1.5);
      card.lookAt(out);
      const p = at.clone().addScaledVector(out, r * 0.8);
      card.translate(p.x, p.y, p.z);
      const lit = p.clone().sub(middle).normalize();
      const n = card.attributes.normal as THREE.BufferAttribute;
      for (let v = 0; v < n.count; v++) n.setXYZ(v, lit.x, lit.y, lit.z);
      cards.push(card);
    }
  for (const [geometry, material] of [
    [grandWood(), plain('#5a4335', 0.95)],
    [mergeGeometries(cards)!, leafy(leafTexture(true))],
  ] as const) {
    const m = new THREE.Mesh(geometry, material);
    m.position.set(HEART_TREE.x, 0, HEART_TREE.z);
    m.castShadow = m.receiveShadow = true;
    group.add(m);
  }
  group.add(grandCarving(plain('#ffffff', 0.95)));
  return group;
}

/** A shade tree: a forked trunk under clumps of leaf cards. */
export function buildTrees(all: PlantSpot[]): THREE.Group {
  const grand = (s: PlantSpot) => Math.hypot(s.x - HEART_TREE.x, s.z - HEART_TREE.z) < 0.1;
  const spots = all.filter((s) => !grand(s));
  const rand = random(9);
  const wood: THREE.BufferGeometry[] = [
    new THREE.CylinderGeometry(0.2, 0.34, 3, 9).translate(0, 1.5, 0),
  ];
  const cards: THREE.BufferGeometry[] = [];
  const middle = new THREE.Vector3(0, 4.4, 0);
  for (let c = 0; c < 9; c++) {
    const a = c * 2.4;
    const r = c === 8 ? 0 : 1.15 + rand() * 0.45;
    const clump = new THREE.Vector3(
      Math.cos(a) * r,
      c === 8 ? 5.9 : 3.6 + rand() * 1.7,
      Math.sin(a) * r,
    );
    if (c < 5) {
      const from = new THREE.Vector3(0, 2.5, 0);
      const limb = new THREE.CylinderGeometry(0.06, 0.13, from.distanceTo(clump), 6);
      limb.applyQuaternion(
        new THREE.Quaternion().setFromUnitVectors(
          new THREE.Vector3(0, 1, 0),
          clump.clone().sub(from).normalize(),
        ),
      );
      const mid = from.add(clump).multiplyScalar(0.5);
      wood.push(limb.translate(mid.x, mid.y, mid.z));
    }
    for (let i = 0; i < 16; i++) {
      const out = new THREE.Vector3(rand() * 2 - 1, rand() * 2 - 1, rand() * 2 - 1).normalize();
      const card = new THREE.PlaneGeometry(1.35, 1.35);
      card.lookAt(out);
      const at = clump.clone().addScaledVector(out, 0.75);
      card.translate(at.x, at.y, at.z);
      // Lit as one round crown.
      const lit = at.clone().sub(middle).normalize();
      const n = card.attributes.normal as THREE.BufferAttribute;
      for (let v = 0; v < n.count; v++) n.setXYZ(v, lit.x, lit.y, lit.z);
      cards.push(card);
    }
  }
  const trees = grow(spots, [
    [mergeGeometries(wood)!, plain('#4f3f33', 0.95)],
    [mergeGeometries(cards)!, leafy(leaves())],
  ]);
  if (spots.length < all.length) trees.add(buildGrandTree());
  return trees;
}
