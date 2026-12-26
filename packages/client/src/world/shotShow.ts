/**
 * What a shot looks like: a bright streak from the gun to wherever it went, a flash at the
 * muzzle, and a few sparks where it lands. Everything's made once and kept, so the first shot
 * costs no more than the rest. (No real lights: adding one would redo every material.)
 */
import * as THREE from 'three';
import { noOutline } from '../style/toon';
import { Sparks } from './sparks';

const MOST = 48;
/** How fast the streaks go (m/s) and how long they are (m): slow enough to see. */
const SPEED = 170;
const LONG = 3.5;
const FLASH_SECONDS = 0.06;

interface Streak {
  from: THREE.Vector3;
  way: THREE.Vector3;
  far: number;
  gone: number;
  sparks: boolean;
}

const bright = (color: string, much: number) => {
  const m = noOutline(new THREE.MeshBasicMaterial({ color, toneMapped: false }));
  m.color.multiplyScalar(much);
  m.userData.live = true;
  return m;
};
const many = (geometry: THREE.BufferGeometry, material: THREE.Material, n: number) => {
  const mesh = new THREE.InstancedMesh(geometry, material, n);
  mesh.frustumCulled = false;
  mesh.castShadow = mesh.receiveShadow = false;
  // (Always at least one, too small to see: so it's ready.)
  mesh.setMatrixAt(0, new THREE.Matrix4().makeScale(0, 0, 0));
  mesh.count = 1;
  return mesh;
};

export class ShotShow {
  private readonly streaks: Streak[] = [];
  private readonly flashes: Array<{ at: THREE.Vector3; left: number; turn: number }> = [];
  private readonly lines = many(new THREE.BoxGeometry(1, 1, 1), bright('#ffe2a0', 2), MOST);
  private readonly bangs = many(new THREE.OctahedronGeometry(1), bright('#ffc45a', 2.5), 12);
  private readonly sparks: Sparks;

  constructor(scene: THREE.Object3D) {
    scene.add(this.lines, this.bangs);
    this.sparks = new Sparks(scene);
  }

  get flying(): number {
    return this.streaks.length;
  }

  /** One shot, of so many bullets. `soft`: which of them hit somebody (no sparks off those). */
  fire(from: THREE.Vector3, ends: THREE.Vector3[], soft: ReadonlySet<number>): void {
    if (this.flashes.length < 12)
      this.flashes.push({ at: from.clone(), left: FLASH_SECONDS, turn: Math.random() * 3 });
    ends.forEach((end, i) => {
      if (this.streaks.length >= MOST) return;
      const way = end.clone().sub(from);
      const far = way.length();
      if (far < 0.1) return;
      way.divideScalar(far);
      this.streaks.push({ from: from.clone(), way, far, gone: 0, sparks: !soft.has(i) });
    });
  }

  update(dt: number): void {
    const [m, turn, at, size] = [
      new THREE.Matrix4(),
      new THREE.Quaternion(),
      new THREE.Vector3(),
      new THREE.Vector3(),
    ];
    const ahead = new THREE.Vector3(0, 0, 1);
    for (let i = this.streaks.length - 1; i >= 0; i--) {
      const s = this.streaks[i]!;
      s.gone += SPEED * dt;
      if (s.gone < s.far) continue;
      this.streaks.splice(i, 1);
      if (s.sparks) this.sparks.burst(at.copy(s.from).addScaledVector(s.way, s.far), 5);
    }
    this.streaks.forEach((s, i) => {
      const long = Math.min(LONG, s.gone);
      at.copy(s.from).addScaledVector(s.way, s.gone - long / 2);
      size.set(0.03, 0.03, long);
      this.lines.setMatrixAt(i, m.compose(at, turn.setFromUnitVectors(ahead, s.way), size));
    });
    for (let i = this.flashes.length - 1; i >= 0; i--)
      if ((this.flashes[i]!.left -= dt) <= 0) this.flashes.splice(i, 1);
    this.flashes.forEach((f, i) => {
      const s = 0.12 + 0.12 * (f.left / FLASH_SECONDS);
      turn.setFromEuler(new THREE.Euler(f.turn, f.turn * 2, 0));
      this.bangs.setMatrixAt(i, m.compose(f.at, turn, size.set(s, s * 0.7, s)));
    });
    for (const [mesh, n] of [
      [this.lines, this.streaks.length],
      [this.bangs, this.flashes.length],
    ] as const) {
      if (!n) mesh.setMatrixAt(0, m.makeScale(0, 0, 0));
      mesh.count = Math.max(1, n);
      mesh.instanceMatrix.needsUpdate = true;
    }
    this.sparks.update(dt);
  }
}
