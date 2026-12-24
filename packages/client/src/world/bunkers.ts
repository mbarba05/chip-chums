/** The shapes of Splat Park's bunkers: drawn by town.ts, and what paint sticks to. */
import type { PaintBunker } from '@chip-chums/shared';
import * as THREE from 'three';

export interface BunkerPart {
  geometry: THREE.BufferGeometry;
  color: string;
  x: number;
  y: number;
  z: number;
  rotY: number;
}

/** So each bunker's color and turn are its own, the same every time. */
export const bunkerSeed = (b: PaintBunker) => Math.abs(Math.round(b.x * 7 + b.z * 13));

export function bunkerParts(b: PaintBunker): BunkerPart[] {
  const part = (geometry: THREE.BufferGeometry, color: string, y: number, rotY = 0) => ({
    geometry,
    color,
    x: b.x,
    y,
    z: b.z,
    rotY,
  });
  const color = ['#e8414b', '#4b8bff', '#ffc83d', '#3cc6c0'][bunkerSeed(b) % 4]!;
  switch (b.kind) {
    case 'wall': {
      const along = b.along === 'x';
      const box = new THREE.BoxGeometry(along ? b.length : 1, 1.5, along ? 1 : b.length);
      return [part(box, '#c9a06a', 0.75)];
    }
    case 'can':
      return [
        part(new THREE.CylinderGeometry(b.r, b.r, 2, 28), color, 1),
        part(new THREE.SphereGeometry(b.r, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2), color, 2),
        part(new THREE.CylinderGeometry(b.r + 0.02, b.r + 0.02, 0.3, 28), '#ffffff', 1.2),
      ];
    case 'wedge':
      return [part(new THREE.ConeGeometry(b.r + 0.3, 2, 3), color, 1, bunkerSeed(b))];
    default:
      return [
        part(new THREE.CylinderGeometry(b.r, b.r, 1.1, 20), '#4b6a9a', 0.55),
        part(new THREE.CylinderGeometry(b.r + 0.02, b.r + 0.02, 0.08, 20), '#2a3a5a', 0.75),
      ];
  }
}

/** The bunkers as meshes to aim at (not to draw), each bunker's in a group of its own. */
export function bunkerTargets(bunkers: readonly PaintBunker[]): THREE.Mesh[] {
  return bunkers.flatMap((b) => {
    const bunker = new THREE.Group();
    return bunkerParts(b).map((p) => {
      const mesh = new THREE.Mesh(p.geometry);
      mesh.position.set(p.x, p.y, p.z);
      mesh.rotation.y = p.rotY;
      mesh.updateMatrixWorld(true);
      bunker.add(mesh);
      return mesh;
    });
  });
}
