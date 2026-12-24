/**
 * The Chip Chums art style: flat "cel" shading with thick dark outlines.
 *
 * - MeshToonMaterial with a 3-step gradient map gives hard-edged light bands.
 * - Three's OutlineEffect draws an inverted-hull outline around every mesh.
 * - Small things (cards, labels, glowing bulbs) opt out of outlines.
 */
import * as THREE from 'three';
import { OutlineEffect } from 'three/addons/effects/OutlineEffect.js';

export const PALETTE = {
  ink: '#2a1838',
  night: '#1a1026',
  wall: '#3d2756',
  wallStripe: '#4a2f68',
  carpet: '#6a2658',
  carpetLine: '#86356f',
  gold: '#ffc83d',
  goldDeep: '#d9a33a',
  cream: '#fff3a8',
  neonPink: '#ff5fb0',
  neonGold: '#ffd84d',
  felt: '#2fae64',
  feltBlue: '#2b7fd6',
  wood: '#9a5530',
  woodDark: '#5e2c1a',
  velvet: '#c2304a',
  red: '#e8414b',
  blue: '#4b8bff',
  teal: '#3cc6c0',
} as const;

const SHADES = 63;
/** The light bands: three hard steps, or (for the realistic look) one soft ramp. */
function shades(soft: boolean): Uint8Array {
  const data = new Uint8Array(SHADES * 4).fill(255);
  for (let i = 0; i < SHADES; i++) {
    const t = i / (SHADES - 1);
    const v = soft
      ? 95 + 160 * t * t * (3 - 2 * t)
      : [110, 190, 255][Math.floor((i * 3) / SHADES)]!;
    data.fill(v, i * 4, i * 4 + 3);
  }
  return data;
}

const gradientMap = (() => {
  const tex = new THREE.DataTexture(shades(false), SHADES, 1);
  tex.minFilter = tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return tex;
})();

/** Shade every cartoon material softly, or in bands. */
export function setSoftShading(soft: boolean): void {
  (gradientMap.image.data as Uint8Array).set(shades(soft));
  gradientMap.needsUpdate = true;
}

export function toon(
  color: THREE.ColorRepresentation,
  extra: THREE.MeshToonMaterialParameters = {},
): THREE.MeshToonMaterial {
  return new THREE.MeshToonMaterial({ color, gradientMap, ...extra });
}

/** Exclude a material from the outline pass. */
export function noOutline<T extends THREE.Material>(material: T): T {
  material.userData.outlineParameters = { visible: false };
  return material;
}

export interface Placement {
  x?: number;
  y?: number;
  z?: number;
}

/** Create a mesh that casts and receives shadows and add it to `parent`. */
export function addMesh(
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  material: THREE.Material | THREE.Material[],
  { x = 0, y = 0, z = 0 }: Placement = {},
): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

/** Draw into a canvas and turn it into a texture (signs, cards, carpets, labels). */
export function canvasTexture(
  width: number,
  height: number,
  draw: (g: CanvasRenderingContext2D, w: number, h: number) => void,
  repeat?: [number, number],
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d')!, width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  if (repeat) {
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(...repeat);
  }
  return texture;
}

export const FONT = '"Arial Rounded MT Bold", "Nunito", "Segoe UI", sans-serif';

export function createOutlineEffect(
  renderer: THREE.WebGLRenderer,
  thickness = 0.0045,
): OutlineEffect {
  return new OutlineEffect(renderer, {
    defaultThickness: thickness,
    defaultColor: [0.12, 0.07, 0.17],
  });
}
