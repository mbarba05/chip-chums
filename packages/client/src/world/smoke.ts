/**
 * Puffs of smoke (a car crash): grey balls that billow up, swell and fade
 * away over a couple of seconds, then are gone.
 */
import * as THREE from 'three';
import { noOutline } from '../style/toon';

const LIFE = 2.4;

interface Puff {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  age: number;
  rise: THREE.Vector3;
  size: number;
  /** How solid it starts (0.85 if not said). */
  faint?: number;
}

export class Smoke {
  private readonly group = new THREE.Group();
  private readonly puffs: Puff[] = [];
  private readonly geometry = new THREE.IcosahedronGeometry(1, 1);

  constructor(
    parent: THREE.Object3D,
    private readonly random: () => number = Math.random,
  ) {
    this.group.name = 'smoke';
    parent.add(this.group);
  }

  /** A burst of smoke at a point. `strength` 0–1 makes more, bigger puffs. */
  burst(x: number, y: number, z: number, strength = 1): void {
    const n = 5 + Math.round(strength * 5);
    for (let i = 0; i < n; i++) {
      const material = noOutline(
        new THREE.MeshBasicMaterial({
          color: '#d9d4e6',
          transparent: true,
          opacity: 0.85,
          depthWrite: false,
        }),
      );
      const mesh = new THREE.Mesh(this.geometry, material);
      mesh.position.set(
        x + (this.random() - 0.5) * 1.2,
        y + this.random() * 0.5,
        z + (this.random() - 0.5) * 1.2,
      );
      mesh.castShadow = false;
      this.group.add(mesh);
      this.puffs.push({
        mesh,
        material,
        age: -this.random() * 0.25,
        rise: new THREE.Vector3(
          (this.random() - 0.5) * 0.8,
          0.9 + this.random() * 0.8,
          (this.random() - 0.5) * 0.8,
        ),
        size: 0.35 + this.random() * 0.35 * (0.5 + strength),
      });
    }
  }

  /** One small puff: tires sliding, or (dark) an engine that's had it. */
  wisp(at: THREE.Vector3Like, dark = false): void {
    const material = noOutline(
      new THREE.MeshBasicMaterial({
        color: dark ? '#4a4550' : '#d9d4e6',
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
    );
    const mesh = new THREE.Mesh(this.geometry, material);
    const r = () => this.random() - 0.5;
    mesh.position.set(at.x + r() * 0.3, at.y, at.z + r() * 0.3);
    mesh.castShadow = false;
    this.group.add(mesh);
    const rise = new THREE.Vector3(r() * 0.6, dark ? 1.6 : 0.6, r() * 0.6);
    this.puffs.push({
      mesh,
      material,
      age: 0,
      rise,
      size: 0.2 + this.random() * 0.15,
      faint: 0.45,
    });
  }

  update(dt: number): void {
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const p = this.puffs[i]!;
      p.age += dt;
      const t = Math.max(0, p.age) / LIFE;
      if (t >= 1) {
        this.group.remove(p.mesh);
        p.material.dispose();
        this.puffs.splice(i, 1);
        continue;
      }
      p.mesh.visible = p.age >= 0;
      p.mesh.position.addScaledVector(p.rise, dt * (1 - t * 0.6));
      p.mesh.scale.setScalar(p.size * (1 + t * 2.2));
      p.material.opacity = (p.faint ?? 0.85) * (1 - t) ** 1.5;
    }
  }

  /** How many puffs are still around (for tests). */
  get count(): number {
    return this.puffs.length;
  }
}
