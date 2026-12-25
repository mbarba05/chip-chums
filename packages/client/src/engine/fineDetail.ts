import type * as THREE from 'three';

/** Smaller than this for how far off it is (radius over distance): a couple of pixels. */
const TOO_SMALL = 0.0025;
/** Seconds between looks round. */
const EVERY = 0.25;

/**
 * From up in an aircraft the whole town's in view, and most of the things in it (whiskers,
 * buttons, table legs) are specks. This leaves out whatever's too small to make out from
 * there, and puts it all back on the way down.
 *
 * (It takes things off the camera's layer, rather than hiding them, so that it never argues
 * with whatever else decides if they show; what's inside them is still drawn.)
 */
export class FineDetail {
  private readonly left = new Map<THREE.Object3D, number>();
  private next = 0;

  constructor(private readonly scene: THREE.Object3D) {}

  update(time: number, aloft: boolean, eye: THREE.Vector3): void {
    if (!aloft) {
      if (this.left.size) this.restore();
      return;
    }
    if (time < this.next) return;
    this.next = time + EVERY;
    this.look(this.scene, eye);
    // (Anything gone from the town since, or hidden, comes back to how it was.)
    for (const [o, mask] of this.left) {
      if (o.parent) continue;
      o.layers.mask = mask;
      this.left.delete(o);
    }
  }

  private restore(): void {
    for (const [o, mask] of this.left) o.layers.mask = mask;
    this.left.clear();
  }

  private look(o: THREE.Object3D, eye: THREE.Vector3): void {
    if (!o.visible) return;
    const mesh = o as THREE.Mesh & { isInstancedMesh?: boolean };
    if (mesh.isMesh && !mesh.isInstancedMesh && o.frustumCulled) this.weigh(mesh, eye);
    for (const child of o.children) this.look(child, eye);
  }

  private weigh(mesh: THREE.Mesh, eye: THREE.Vector3): void {
    if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
    const { center, radius } = mesh.geometry.boundingSphere!;
    const m = mesh.matrixWorld.elements;
    const { x, y, z } = center;
    const far = Math.hypot(
      m[0] * x + m[4] * y + m[8] * z + m[12] - eye.x,
      m[1] * x + m[5] * y + m[9] * z + m[13] - eye.y,
      m[2] * x + m[6] * y + m[10] * z + m[14] - eye.z,
    );
    const small = radius * mesh.matrixWorld.getMaxScaleOnAxis() < far * TOO_SMALL;
    const was = this.left.get(mesh);
    if (small && was === undefined) {
      this.left.set(mesh, mesh.layers.mask);
      mesh.layers.mask = 0;
    } else if (!small && was !== undefined) {
      mesh.layers.mask = was;
      this.left.delete(mesh);
    }
  }
}
