/** Rings spreading out over the water round everyone who's in it. */
import { SEA_Y } from '@chip-chums/shared';
import * as THREE from 'three';
import { noOutline } from '../style/toon';

/** Rings round each swimmer, and the most swimmers they're drawn for. */
const RINGS = 2;
const MOST = 12;
/** A ring lasts this long (s), and gets this wide (m). */
const LASTS = 1.5;
const WIDE = 1.7;

export class Ripples {
  readonly group = new THREE.Group();
  private readonly rings: Array<THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>> = [];

  constructor() {
    this.group.name = 'ripples';
    const shape = new THREE.RingGeometry(0.86, 1, 32).rotateX(-Math.PI / 2);
    for (let i = 0; i < MOST * RINGS; i++) {
      const ring = new THREE.Mesh(
        shape,
        noOutline(
          new THREE.MeshBasicMaterial({ color: '#f4fbff', transparent: true, depthWrite: false }),
        ),
      );
      ring.visible = false;
      this.rings.push(ring);
      this.group.add(ring);
    }
  }

  /** Everyone whose feet are under the water. */
  update(time: number, feet: Iterable<{ x: number; y: number; z: number }>): void {
    let n = 0;
    for (const at of feet) {
      if (at.y > SEA_Y - 0.05 || n >= MOST * RINGS) continue;
      for (let k = 0; k < RINGS; k++) {
        const ring = this.rings[n++]!;
        const t = (time / LASTS + k / RINGS) % 1;
        ring.visible = true;
        ring.position.set(at.x, SEA_Y + 0.07, at.z);
        ring.scale.setScalar(0.45 + t * (WIDE - 0.45));
        ring.material.opacity = 0.55 * (1 - t);
      }
    }
    for (; n < this.rings.length; n++) this.rings[n]!.visible = false;
  }
}
