/** The white water boats leave behind them: patches of foam that spread out and fade. */
import { SEA_Y } from '@chip-chums/shared';
import * as THREE from 'three';
import { noOutline } from '../style/toon';

/** The most patches at once, how long each lasts (s), and how far apart they're laid (m). */
const MOST = 160;
const LASTS = 2.6;
const EVERY = 0.9;

interface Patch {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  age: number;
  size: number;
  strong: number;
}

export class Wake {
  readonly group = new THREE.Group();
  private readonly patches: Patch[] = [];
  private next = 0;
  /** How far each boat's gone since its last patch. */
  private readonly since = new Map<string, { x: number; z: number }>();

  constructor() {
    this.group.name = 'wake';
    const shape = new THREE.CircleGeometry(1, 14).rotateX(-Math.PI / 2);
    for (let i = 0; i < MOST; i++) {
      const mesh = new THREE.Mesh(
        shape,
        noOutline(
          new THREE.MeshBasicMaterial({ color: '#f4fbff', transparent: true, depthWrite: false }),
        ),
      );
      mesh.visible = false;
      this.group.add(mesh);
      this.patches.push({ mesh, age: LASTS, size: 1, strong: 0 });
    }
  }

  /** A boat's stern is here, this wide, going this fast (m/s). */
  trail(id: string, x: number, z: number, rotY: number, wide: number, speed: number): void {
    const was = this.since.get(id);
    if (was && Math.hypot(x - was.x, z - was.z) < EVERY) return;
    this.since.set(id, { x, z });
    const going = Math.min(1, Math.abs(speed) / 16);
    if (!was || going < 0.1) return;
    // Either side of the stern: the two arms of a V, as they spread.
    for (const s of [-1, 1]) {
      const p = this.patches[this.next]!;
      this.next = (this.next + 1) % MOST;
      p.age = 0;
      p.size = wide * (0.25 + 0.2 * going);
      p.strong = 0.25 + 0.45 * going;
      const off = s * wide * 0.35;
      p.mesh.position.set(
        x + Math.cos(rotY) * off,
        SEA_Y + 0.055 + (this.next % 8) * 0.002,
        z - Math.sin(rotY) * off,
      );
    }
  }

  update(dt: number): void {
    for (const p of this.patches) {
      p.age += dt;
      const t = p.age / LASTS;
      p.mesh.visible = t < 1;
      if (t >= 1) continue;
      p.mesh.scale.setScalar(p.size * (1 + t * 2.2));
      p.mesh.material.opacity = p.strong * (1 - t) ** 1.4;
    }
  }

  clear(): void {
    this.since.clear();
    for (const p of this.patches) p.age = LASTS;
  }

  /** How many patches there are now (for tests). */
  get count(): number {
    return this.patches.filter((p) => p.age < LASTS).length;
  }
}
