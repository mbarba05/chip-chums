/** Palm trees and leafy hedges for the realistic look: leaf pictures on bent cards, instanced. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { canvasTexture, noOutline } from '../style/toon';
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

function leafTexture(): THREE.CanvasTexture {
  return canvasTexture(256, 256, (c, w, h) => {
    const rand = random(5);
    for (let i = 0; i < 150; i++) {
      const a = rand() * Math.PI * 2;
      const d = Math.sqrt(rand()) * w * 0.4;
      c.save();
      c.translate(w / 2 + Math.cos(a) * d, h / 2 + Math.sin(a) * d);
      c.rotate(rand() * 7);
      c.fillStyle = `hsl(${95 + rand() * 30}, ${32 + rand() * 20}%, ${15 + rand() * 20}%)`;
      c.beginPath();
      c.ellipse(0, 0, 13, 6, 0, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }
  });
}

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
function palmTrunk(): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(0.13, 0.17, TRUNK, 12, 46).translate(0, TRUNK / 2, 0);
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let v = 0; v < p.count; v++) {
    const y = p.getY(v);
    const t = y / TRUNK;
    const ring = 1 + 0.09 * (Math.round(t * 46) % 2) + 0.7 * Math.exp(-y * 3);
    p.setX(v, p.getX(v) * ring + 0.55 * t * t);
    p.setZ(v, p.getZ(v) * ring);
  }
  g.computeVertexNormals();
  return g;
}

export function buildPalms(spots: Array<{ x: number; z: number }>): THREE.Group {
  const group = new THREE.Group();
  const rand = random(41);
  const at = spots.map(({ x, z }) => {
    const size = 0.9 + rand() * 0.35;
    return new THREE.Matrix4().compose(
      new THREE.Vector3(x, 0, z),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rand() * 7),
      new THREE.Vector3(size, size, size),
    );
  });
  for (const [geometry, material] of [
    [palmTrunk(), plain('#6f5d49', 0.95)],
    [palmCrown(), leafy(frondTexture())],
  ] as const) {
    const m = new THREE.InstancedMesh(geometry, material, at.length);
    at.forEach((matrix, i) => m.setMatrixAt(i, matrix));
    m.castShadow = m.receiveShadow = true;
    group.add(m);
  }
  return group;
}

/** A clipped hedge: leaf cards packed over each bush of the old one. */
export function buildHedges(spots: Array<{ x: number; z: number }>): THREE.InstancedMesh {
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
  const mesh = new THREE.InstancedMesh(mergeGeometries(cards)!, leafy(leafTexture()), spots.length);
  spots.forEach(({ x, z }, i) => mesh.setMatrixAt(i, new THREE.Matrix4().setPosition(x, 0, z)));
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}
