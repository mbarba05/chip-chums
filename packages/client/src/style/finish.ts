/**
 * What a surface is made of. The cartoon look ignores it; the realistic look
 * (world/realLook.ts) uses it to pick a stand-in material: real asphalt for
 * 'road', brick for 'brick'. 'hidden' things are swapped for new models.
 */
import type { CarModelId } from '@chip-chums/shared';
import type * as THREE from 'three';

export type Finish =
  | 'road'
  /** Road with its paint (lanes, bays) in the cartoon texture: laid over the asphalt. */
  | 'linedRoad'
  | 'dirt'
  /** Indoors, keeping the pattern the cartoon texture draws. */
  | 'carpet'
  | 'wallpaper'
  | 'tile'
  | 'cloth'
  | 'siding'
  | 'roof'
  | 'sidewalk'
  | 'concrete'
  | 'brick'
  | 'stucco'
  | 'grass'
  | 'canvas'
  /** Flat roofs: tar and grit. */
  | 'felt'
  | 'metal'
  /** Downtown's windows (downtown.ts): glass with rooms behind it, some lit. */
  | 'window'
  | 'water'
  | 'sand'
  | 'leaves'
  | 'paint'
  /** On an animal (see critter.ts). */
  | 'fur'
  | 'gloss'
  | 'knit'
  | 'denim'
  | 'suiting'
  | 'leather'
  | 'hair'
  | 'iris'
  | 'hidden';

/** Say what a material is made of. */
export function finish<T extends THREE.Material>(material: T, name: Finish): T {
  material.userData.finish = name;
  return material;
}

/** A plant the realistic look grows in place of a cartoon one: on the piece at its middle. */
export interface Plant {
  /** A street palm's tall enough to stand clear of the shop signs. */
  kind: 'palm' | 'streetPalm' | 'tree' | 'bush' | 'potted';
  /** How far that piece's middle is above the ground. */
  up: number;
}
export interface PlantSpot {
  kind: Plant['kind'];
  x: number;
  y: number;
  z: number;
}
export interface DisplayCar {
  model: CarModelId;
  color: string;
}

/** Mark a mesh as (part of) a plant. */
export function plant(mesh: THREE.Object3D, kind: Plant['kind'], up: number): void {
  mesh.userData.plant = { kind, up } satisfies Plant;
}

export const finishOf = (m: THREE.Material) => m.userData.finish as Finish | undefined;

/** Each cartoon material's realistic stand-in. (Not in userData, which gets copied as JSON.) */
const standIns = new WeakMap<THREE.Material, THREE.Material>();
export const realOf = (m: THREE.Material) => standIns.get(m);
export const setReal = (m: THREE.Material, real: THREE.Material) => void standIns.set(m, real);
