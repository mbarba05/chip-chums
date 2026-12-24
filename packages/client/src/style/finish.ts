/**
 * What a surface is made of. The cartoon look ignores it; the realistic look
 * (world/realLook.ts) uses it to pick a stand-in material: real asphalt for
 * 'road', brick for 'brick'. 'hidden' things are swapped for new models.
 */
import type * as THREE from 'three';

export type Finish =
  'road' | 'sidewalk' | 'concrete' | 'brick' | 'stucco' | 'grass' | 'canvas' | 'paint' | 'hidden';

/** Say what a material is made of. */
export function finish<T extends THREE.Material>(material: T, name: Finish): T {
  material.userData.finish = name;
  return material;
}

export const finishOf = (m: THREE.Material) => m.userData.finish as Finish | undefined;

/** Each cartoon material's realistic stand-in. (Not in userData, which gets copied as JSON.) */
const standIns = new WeakMap<THREE.Material, THREE.Material>();
export const realOf = (m: THREE.Material) => standIns.get(m);
export const setReal = (m: THREE.Material, real: THREE.Material) => void standIns.set(m, real);
