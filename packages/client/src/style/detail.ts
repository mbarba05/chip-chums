/**
 * Keeping the frame rate up: every mesh that casts a shadow is drawn a second
 * time each frame, into the sun's shadow map. A chip, a bottle or a whisker
 * casts a shadow too small to see, so they don't.
 */
import * as THREE from 'three';

/** Meshes smaller than this (the radius round them, in meters) cast no shadow. */
export const SHADOW_MIN_RADIUS = 0.22;

const scale = new THREE.Vector3();

/** How big a mesh is in the world: the radius of a ball round it. */
export function worldRadius(mesh: THREE.Mesh): number {
  const g = mesh.geometry;
  if (!g.boundingSphere) g.computeBoundingSphere();
  mesh.getWorldScale(scale);
  return (g.boundingSphere?.radius ?? 0) * Math.max(scale.x, scale.y, scale.z);
}

/** Stop `root`'s small meshes casting shadows. Returns how many it changed. */
export function trimShadows(root: THREE.Object3D): number {
  root.updateMatrixWorld(true);
  let trimmed = 0;
  root.traverse((o) => {
    if (o instanceof THREE.Mesh && o.castShadow && worldRadius(o) < SHADOW_MIN_RADIUS) {
      o.castShadow = false;
      trimmed++;
    }
  });
  return trimmed;
}

/** How far the sun's shadows reach round you (half the square's side, meters). */
export const SHADOW_REACH = 40;

/**
 * The sun's shadow, following you: a square of shadow map round where you are,
 * not the whole town. Only what's near you is drawn into it, and the shadows
 * are sharper for it. The square moves a whole shadow-map texel at a time, so
 * shadow edges don't shimmer as you walk.
 */
export class ShadowFollow {
  private readonly toward = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private readonly up = new THREE.Vector3();
  /** One shadow-map pixel, in meters (the map's size can change: see the graphics setting). */
  private get texel(): number {
    return (2 * SHADOW_REACH) / this.sun.shadow.mapSize.x;
  }
  private readonly last = new THREE.Vector3(NaN, NaN, NaN);

  constructor(private readonly sun: THREE.DirectionalLight) {
    // The direction to the sun, as it was set up (position relative to the target).
    this.aim(sun.position.clone().sub(sun.target.position));
    Object.assign(sun.shadow.camera, {
      left: -SHADOW_REACH,
      right: SHADOW_REACH,
      top: SHADOW_REACH,
      bottom: -SHADOW_REACH,
      near: 1,
      far: 140,
    });
    sun.shadow.camera.updateProjectionMatrix();
  }

  /** Move the sun: `toward` points at it. */
  aim(toward: THREE.Vector3): void {
    this.toward.copy(toward).normalize();
    this.right.set(0, 1, 0).cross(this.toward).normalize();
    this.up.copy(this.toward).cross(this.right).normalize();
    this.last.set(NaN, NaN, NaN);
  }

  update(focus: { x: number; y: number; z: number }): void {
    const center = snapped(new THREE.Vector3(focus.x, 0, focus.z), this.right, this.up, this.texel);
    if (center.equals(this.last)) return;
    this.last.copy(center);
    this.sun.target.position.copy(center);
    this.sun.position.copy(center).addScaledVector(this.toward, 60);
    this.sun.target.updateMatrixWorld();
    this.sun.updateMatrixWorld();
  }
}

/** `p` moved across the sun's view to the nearest whole texel (its distance along the sun's ray kept). */
export function snapped(
  p: THREE.Vector3,
  right: THREE.Vector3,
  up: THREE.Vector3,
  texel: number,
): THREE.Vector3 {
  const x = p.dot(right);
  const y = p.dot(up);
  return p
    .clone()
    .addScaledVector(right, Math.round(x / texel) * texel - x)
    .addScaledVector(up, Math.round(y / texel) * texel - y);
}
