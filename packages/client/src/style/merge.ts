/**
 * Merge a group of static meshes into one mesh per look, so a street of
 * houses costs a handful of draw calls instead of hundreds.
 *
 * Meshes merge when they'd draw the same: same kind of material, color,
 * texture, transparency and outline, and the same shadow settings. Meshes
 * marked `userData.blocker` merge only with each other, and come back as the
 * camera's blockers. Anything marked `userData.dynamic` is left alone.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { DisplayCar, Plant, PlantSpot } from './finish';

type AnyMaterial = THREE.Material & {
  color?: THREE.Color;
  map?: THREE.Texture | null;
  emissive?: THREE.Color;
  roughness?: number;
  metalness?: number;
};

function lookOf(mesh: THREE.Mesh): string {
  const m = mesh.material as AnyMaterial;
  return [
    m.type,
    m.color?.getHexString() ?? '',
    m.emissive?.getHexString() ?? '',
    m.map?.uuid ?? '',
    m.transparent,
    m.opacity,
    m.side,
    m.depthWrite,
    m.roughness ?? '',
    m.metalness ?? '',
    m.userData.finish ?? '',
    m.userData.live ?? '',
    m.userData.outlineParameters?.visible ?? true,
    mesh.castShadow,
    mesh.receiveShadow,
    Boolean(mesh.userData.blocker),
  ].join('|');
}

/** Merge `root`'s static meshes in place. Returns the merged blockers. */
export function mergeStatic(root: THREE.Object3D): THREE.Mesh[] {
  root.updateMatrixWorld(true);
  const toRoot = root.matrixWorld.clone().invert();
  const looks = new Map<string, { sample: THREE.Mesh; parts: THREE.BufferGeometry[] }>();
  const merged: THREE.Mesh[] = [];
  // What the realistic look puts new models in place of: merged, nobody could tell where they were.
  const plants: PlantSpot[] = [];
  const cars: Array<DisplayCar & { matrix: THREE.Matrix4 }> = [];
  root.traverse((o) => {
    const p = o.userData.plant as Plant | undefined;
    if (p) {
      const at = o.getWorldPosition(new THREE.Vector3()).applyMatrix4(toRoot);
      plants.push({ kind: p.kind, x: at.x, y: at.y - p.up, z: at.z });
    }
    if (o.userData.car)
      cars.push({
        ...(o.userData.car as DisplayCar),
        matrix: new THREE.Matrix4().multiplyMatrices(toRoot, o.matrixWorld),
      });
  });
  root.userData.plants = plants;
  root.userData.cars = cars;
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || Array.isArray(o.material)) return;
    if (o.userData.dynamic || !o.geometry.attributes.uv || !o.geometry.attributes.normal) return;
    const geometry = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    for (const name of Object.keys(geometry.attributes))
      if (name !== 'position' && name !== 'normal' && name !== 'uv') geometry.deleteAttribute(name);
    geometry.clearGroups();
    geometry.applyMatrix4(new THREE.Matrix4().multiplyMatrices(toRoot, o.matrixWorld));
    const key = lookOf(o);
    const look = looks.get(key) ?? { sample: o as THREE.Mesh, parts: [] as THREE.BufferGeometry[] };
    look.parts.push(geometry);
    looks.set(key, look);
    merged.push(o);
  });
  for (const o of merged) o.removeFromParent();
  // Empty groups left behind.
  const empty: THREE.Object3D[] = [];
  root.traverse((o) => {
    if (o !== root && o.type === 'Group' && o.children.length === 0) empty.push(o);
  });
  for (const o of empty) o.removeFromParent();

  const blockers: THREE.Mesh[] = [];
  for (const { sample, parts } of looks.values()) {
    const geometry = mergeGeometries(parts);
    for (const p of parts) p.dispose();
    if (!geometry) continue;
    const mesh = new THREE.Mesh(geometry, sample.material);
    mesh.castShadow = sample.castShadow;
    mesh.receiveShadow = sample.receiveShadow;
    root.add(mesh);
    if (sample.userData.blocker) blockers.push(mesh);
  }
  return blockers;
}

/** Leave `root` and everything in it out of any merge (it moves, or changes). */
export function markDynamic(root: THREE.Object3D): void {
  root.traverse((o) => (o.userData.dynamic = true));
}
