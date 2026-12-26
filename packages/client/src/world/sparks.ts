/**
 * Sparks: a shower of bright streaks where metal hits something, bouncing once or twice on
 * the road and gone in under a second. All of them are one draw.
 */
import * as THREE from 'three';
import { noOutline } from '../style/toon';

const MOST = 160;
const GRAVITY = 14;

interface Spark {
  at: THREE.Vector3;
  going: THREE.Vector3;
  left: number;
  floor: number;
}

export class Sparks {
  private readonly mesh: THREE.InstancedMesh;
  private readonly flying: Spark[] = [];

  constructor(
    parent: THREE.Object3D,
    private readonly random: () => number = Math.random,
  ) {
    const material = noOutline(
      new THREE.MeshBasicMaterial({ color: '#ffc46b', toneMapped: false }),
    );
    material.color.multiplyScalar(2.2); // (bright enough to glow)
    material.userData.live = true;
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, MOST);
    this.mesh.name = 'sparks';
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = this.mesh.receiveShadow = false;
    // (One, too small to see, always there: so there's no hitch the first time.)
    this.mesh.setMatrixAt(0, new THREE.Matrix4().makeScale(0, 0, 0));
    this.mesh.count = 1;
    parent.add(this.mesh);
  }

  get count(): number {
    return this.flying.length;
  }

  /** A shower of them, thrown mostly `way` (m/s) on top of all round. */
  burst(at: THREE.Vector3Like, n: number, way = { x: 0, z: 0 }): void {
    const r = () => this.random() - 0.5;
    for (let i = 0; i < n && this.flying.length < MOST; i++)
      this.flying.push({
        at: new THREE.Vector3(at.x + r() * 0.5, at.y + r() * 0.3, at.z + r() * 0.5),
        going: new THREE.Vector3(way.x + r() * 9, 1.5 + this.random() * 4.5, way.z + r() * 9),
        left: 0.3 + this.random() * 0.5,
        floor: at.y - 0.6,
      });
  }

  update(dt: number): void {
    const spin = new THREE.Quaternion();
    const long = new THREE.Vector3();
    const size = new THREE.Vector3();
    const ahead = new THREE.Vector3(0, 0, 1);
    const m = new THREE.Matrix4();
    for (let i = this.flying.length - 1; i >= 0; i--) {
      const s = this.flying[i]!;
      s.left -= dt;
      if (s.left <= 0) {
        this.flying.splice(i, 1);
        continue;
      }
      s.going.y -= GRAVITY * dt;
      s.at.addScaledVector(s.going, dt);
      if (s.at.y < s.floor && s.going.y < 0) {
        s.at.y = s.floor;
        s.going.multiplyScalar(0.55).setY(-s.going.y * 0.6);
      }
    }
    this.flying.forEach((s, i) => {
      const thick = 0.035 * Math.min(1, s.left * 5);
      long.copy(s.going).normalize();
      size.set(thick, thick, 0.08 + s.going.length() * 0.035);
      this.mesh.setMatrixAt(i, m.compose(s.at, spin.setFromUnitVectors(ahead, long), size));
    });
    if (!this.flying.length) this.mesh.setMatrixAt(0, m.makeScale(0, 0, 0));
    this.mesh.count = Math.max(1, this.flying.length);
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
