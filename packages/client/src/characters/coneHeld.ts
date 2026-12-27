/**
 * Ice cream in a critter's paw: scoops on a cone, or a pop on a stick, that go
 * down from the top as it's eaten.
 */
import * as THREE from 'three';
import { addMesh, toon } from '../style/toon';
import type { HeldFood } from './foodHeld';

/** The scoops on each cone, from the bottom up. */
export const SCOOPS: Record<string, string[]> = {
  strawberry: ['#ff8fb1'],
  mint: ['#8fe3c8'],
  choc: ['#8a5230', '#fff3cf'],
  pileup: ['#ff8fb1', '#fff3cf', '#8fe3c8'],
};
const POP = ['#4b8bff', '#ffd84d', '#ff5f6d'];

/**
 * How much of each piece is left, from the bottom up: the top one goes first, and the next
 * isn't touched till it's gone.
 */
export const piecesLeft = (fill: number, pieces: number): number[] =>
  Array.from({ length: pieces }, (_, i) => Math.max(0, Math.min(1, fill * pieces - i)));

export function buildHeldCone(key: string, item: string): HeldFood {
  const group = new THREE.Group();
  group.name = `food-${key}`;
  const parts: THREE.Mesh[] = [];
  const scoops = SCOOPS[item];
  if (scoops) {
    // Point down, with the point where you'd bite last.
    const cone = new THREE.ConeGeometry(0.075, 0.22, 14).rotateX(Math.PI).translate(0, 0.11, 0);
    parts.push(addMesh(group, cone, toon('#d99a4e'), { y: -0.04 }));
    scoops.forEach((color, i) =>
      parts.push(
        addMesh(group, new THREE.SphereGeometry(0.092 - i * 0.008, 16, 12), toon(color), {
          y: 0.22 + i * 0.115,
        }),
      ),
    );
  } else {
    addMesh(group, new THREE.BoxGeometry(0.03, 0.2, 0.015), toon('#e8c690'), { y: 0.02 });
    POP.forEach((color, i) => {
      const band = new THREE.BoxGeometry(0.13, 0.1, 0.055).translate(0, 0.05, 0);
      parts.push(addMesh(group, band, toon(color), { y: 0.1 + i * 0.1 }));
    });
  }
  return {
    group,
    key,
    setFill(fill) {
      piecesLeft(fill, parts.length).forEach((left, i) => {
        const part = parts[i]!;
        part.visible = left > 0;
        // A cone or a pop gets shorter; a scoop gets smaller all round.
        if (scoops && i > 0) part.scale.setScalar(0.55 + 0.45 * left);
        else part.scale.set(1, Math.max(0.3, left), 1);
      });
    },
  };
}
