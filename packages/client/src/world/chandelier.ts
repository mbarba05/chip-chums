/**
 * A crystal chandelier over a table: a gold chain from the ceiling, two gold
 * rings hung with glowing crystals, candle bulbs round the top, a teardrop
 * at the bottom, and a warm light (and a soft halo) under it.
 *
 * Its pieces are merged into one shape per material and shared between every
 * chandelier, so a room full of them costs a handful of draw calls each.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PALETTE, addMesh, canvasTexture, noOutline, toon } from '../style/toon';

interface Parts {
  gold: THREE.BufferGeometry;
  crystals: THREE.BufferGeometry;
  bulbs: THREE.BufferGeometry;
  goldMaterial: THREE.Material;
  crystalMaterial: THREE.Material;
  bulbMaterial: THREE.Material;
  halo: THREE.SpriteMaterial;
}

/** A shape with no index, as they must all be to merge. */
const loose = (g: THREE.BufferGeometry) => (g.index ? g.toNonIndexed() : g);

let parts: Parts | null = null;

/** The shared shapes, built the first time a chandelier is. Its origin is the bottom ring's middle. */
function chandelierParts(): Parts {
  if (parts) return parts;
  const ring = (r: number, y: number) => {
    const g = new THREE.TorusGeometry(r, 0.05, 6, 32);
    g.rotateX(Math.PI / 2);
    g.translate(0, y, 0);
    return g;
  };
  // The frame: two rings, spokes joining them to the stem, a cup at the top.
  const gold: THREE.BufferGeometry[] = [ring(0.95, 0), ring(0.55, 0.45)];
  const stem = new THREE.CylinderGeometry(0.06, 0.06, 1.1, 8);
  stem.translate(0, 0.35, 0);
  gold.push(stem);
  const cup = new THREE.CylinderGeometry(0.28, 0.12, 0.22, 12);
  cup.translate(0, 0.9, 0);
  gold.push(cup);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const spoke = new THREE.CylinderGeometry(0.025, 0.025, 0.95, 5);
    spoke.rotateZ(Math.PI / 2);
    spoke.translate(0.475, 0, 0);
    spoke.rotateY(a);
    gold.push(spoke);
  }
  // Crystals hanging off both rings, and a teardrop under the middle.
  const crystals: THREE.BufferGeometry[] = [];
  const hang = (r: number, y: number, n: number, size: number, offset = 0) => {
    for (let i = 0; i < n; i++) {
      const a = ((i + offset) / n) * Math.PI * 2;
      const c = new THREE.OctahedronGeometry(size, 0);
      c.scale(0.7, 1.6, 0.7);
      c.translate(Math.cos(a) * r, y - size * 1.6, Math.sin(a) * r);
      crystals.push(c);
    }
  };
  hang(0.95, -0.05, 16, 0.08);
  hang(0.55, 0.4, 10, 0.07, 0.5);
  const drop = new THREE.OctahedronGeometry(0.16, 0);
  drop.scale(0.8, 1.8, 0.8);
  drop.translate(0, -0.45, 0);
  crystals.push(drop);
  // Candle bulbs standing round the bottom ring.
  const bulbs: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const b = new THREE.SphereGeometry(0.09, 8, 6);
    b.scale(1, 1.4, 1);
    b.translate(Math.cos(a) * 0.95, 0.16, Math.sin(a) * 0.95);
    bulbs.push(b);
  }
  const halo = canvasTexture(128, 128, (c, w, h) => {
    const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255, 236, 170, 0.9)');
    g.addColorStop(0.35, 'rgba(255, 214, 120, 0.35)');
    g.addColorStop(1, 'rgba(255, 200, 100, 0)');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
  });
  parts = {
    gold: mergeGeometries(gold.map(loose))!,
    crystals: mergeGeometries(crystals.map(loose))!,
    bulbs: mergeGeometries(bulbs.map(loose))!,
    goldMaterial: toon(PALETTE.gold),
    crystalMaterial: noOutline(
      new THREE.MeshBasicMaterial({ color: '#fff1d0', transparent: true, opacity: 0.92 }),
    ),
    bulbMaterial: noOutline(new THREE.MeshBasicMaterial({ color: '#fff6c8' })),
    halo: new THREE.SpriteMaterial({
      map: halo,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  };
  return parts;
}

/** A chandelier hanging at height `y` (its bottom ring) from a ceiling at `top`, `size` times full size. */
export function addChandelier(
  root: THREE.Group,
  x: number,
  z: number,
  y: number,
  top: number,
  size = 1,
): void {
  const p = chandelierParts();
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.scale.setScalar(size);
  for (const [geometry, material] of [
    [p.gold, p.goldMaterial],
    [p.crystals, p.crystalMaterial],
    [p.bulbs, p.bulbMaterial],
  ] as const) {
    const m = new THREE.Mesh(geometry, material);
    m.castShadow = false;
    g.add(m);
  }
  // A soft glow round it, so it reads as lit from across the room.
  const halo = new THREE.Sprite(p.halo);
  halo.name = 'halo';
  halo.scale.setScalar(3.4);
  halo.position.y = 0.1;
  g.add(halo);
  root.add(g);
  // The chain up to the ceiling.
  const cupTop = y + 1.01 * size;
  const chain = top - cupTop;
  if (chain > 0.05)
    addMesh(root, new THREE.CylinderGeometry(0.035, 0.035, chain, 6), toon(PALETTE.goldDeep), {
      x,
      y: cupTop + chain / 2,
      z,
    }).castShadow = false;
  const light = new THREE.PointLight('#ffd690', 46, 15, 2);
  light.name = 'chandelier';
  light.position.set(x, y - 0.5 * size, z);
  root.add(light);
}
