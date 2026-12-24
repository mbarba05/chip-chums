/** Building things for the realistic look out of many small pieces, drawn as a few. */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { plain } from './realMaterials';
import { noOutline } from './toon';

export type Stuff = 'matte' | 'gloss' | 'cloth' | 'leather' | 'metal' | 'wood' | 'glow' | 'goods';

/** Pieces gathered up by what they're made of, then merged. */
export class Kit {
  private readonly pieces = new Map<Stuff, THREE.BufferGeometry[]>();

  /** Where the pieces added next go: a wall's own corner of the world, say. */
  at: THREE.Matrix4 | null = null;

  add(stuff: Stuff, geometry: THREE.BufferGeometry, color: string): this {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    for (const name of Object.keys(g.attributes))
      if (name !== 'position' && name !== 'normal' && name !== 'uv') g.deleteAttribute(name);
    g.clearGroups();
    if (this.at) g.applyMatrix4(this.at);
    const c = new THREE.Color(color);
    const n = g.getAttribute('position').count;
    const colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) colors.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.pieces.set(stuff, [...(this.pieces.get(stuff) ?? []), g]);
    return this;
  }

  /** A box with its middle at x, y, z; `r` rounds its edges. */
  box(
    stuff: Stuff,
    color: string,
    [w, h, d]: [number, number, number],
    [x, y, z]: [number, number, number],
    r = 0,
  ): this {
    const g = r
      ? new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.01, h / 2.01, d / 2.01))
      : new THREE.BoxGeometry(w, h, d);
    return this.add(stuff, g.translate(x, y, z), color);
  }

  /** An upright post or can. */
  post(
    stuff: Stuff,
    color: string,
    [top, bottom, h]: [number, number, number],
    [x, y, z]: [number, number, number],
    sides = 14,
  ): this {
    return this.add(
      stuff,
      new THREE.CylinderGeometry(top, bottom, h, sides).translate(x, y, z),
      color,
    );
  }

  /** A bar between two points. */
  bar(
    stuff: Stuff,
    color: string,
    r: number,
    from: [number, number, number],
    to: [number, number, number],
  ): this {
    const a = new THREE.Vector3(...from);
    const way = new THREE.Vector3(...to).sub(a);
    const g = new THREE.CylinderGeometry(r, r, way.length(), 10).applyQuaternion(
      new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        way.clone().normalize(),
      ),
    );
    const mid = a.addScaledVector(way, 0.5);
    return this.add(stuff, g.translate(mid.x, mid.y, mid.z), color);
  }

  build(parent: THREE.Object3D, materials: Record<Stuff, THREE.Material>, shadows = false): void {
    for (const [stuff, pieces] of this.pieces) {
      const mesh = new THREE.Mesh(mergeGeometries(pieces)!, materials[stuff]);
      mesh.receiveShadow = stuff !== 'glow';
      mesh.castShadow = shadows && stuff !== 'glow';
      parent.add(mesh);
      for (const p of pieces) p.dispose();
    }
  }
}

/** The same "random" numbers every time. */
export function seeded(seed: number): () => number {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

/** What the pieces are made of: white, for their own colors to show. */
export function plainStuffs(): Record<Stuff, THREE.Material> {
  const colored = { vertexColors: true };
  return {
    matte: plain('#ffffff', 0.75, 0, colored),
    gloss: plain('#ffffff', 0.25, 0, colored),
    cloth: plain('#ffffff', 0.95, 0, colored),
    leather: plain('#ffffff', 0.42, 0, colored),
    metal: plain('#ffffff', 0.25, 1, colored),
    wood: plain('#ffffff', 0.55, 0, colored),
    goods: plain('#ffffff', 0.45, 0, colored),
    glow: noOutline(
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.35, 1.35, 1.35), vertexColors: true }),
    ),
  };
}
