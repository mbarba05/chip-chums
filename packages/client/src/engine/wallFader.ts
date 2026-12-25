/**
 * Fades walls out while they stand between the camera and the player.
 *
 * Most walls pull the camera in front of them instead (see OrbitCamera), but
 * that doesn't work for the casino's front wall: the camera spends most of its
 * time out on the street side of it, looking in. So that wall turns see-through
 * while it's in the way, and comes back once it isn't.
 */
import * as THREE from 'three';
import { realOf } from '../style/finish';

/**
 * How see-through a wall in the way gets (0 is invisible). All the way: a wall
 * made of several pieces (the wall, its baseboard, neon, pillars) left half
 * there stacks into a dark ghost, and its see-through pieces swap drawing order
 * as the camera moves, so it flickers. Gone, it's simply out of the way.
 */
export const FADED_OPACITY = 0;
/** Anything this close to the camera fades too, so it doesn't fill the screen. */
const NEAR_CAMERA = 4;
/** How fast walls fade, per second (exponential). */
const FADE_RATE = 10;

/** True if the segment from `a` to `b` passes through the box. Pure, for testing. */
export function segmentHitsBox(a: THREE.Vector3, b: THREE.Vector3, box: THREE.Box3): boolean {
  const length = a.distanceTo(b);
  if (length < 1e-6) return box.containsPoint(a);
  const ray = new THREE.Ray(a, b.clone().sub(a).divideScalar(length));
  const hit = ray.intersectBox(box, new THREE.Vector3());
  return hit !== null && a.distanceTo(hit) <= length;
}

/** A material, and how it looked before any fading. */
interface Faded {
  material: THREE.Material;
  opacity: number;
  transparent: boolean;
  depthWrite: boolean;
  outlined: boolean;
}

interface Fadeable {
  object: THREE.Object3D;
  /** World-space bounds, measured on the first update (once the scene's matrices are set). */
  box: THREE.Box3 | null;
  materials: Faded[];
  opacity: number;
}

/** The outline pass's per-material switch (see noOutline in style/toon). */
const outlineOf = (m: THREE.Material) =>
  (m.userData.outlineParameters ??= {}) as { visible?: boolean };

export class WallFader {
  private readonly items: Fadeable[] = [];

  /**
   * Fade this object (and everything in it) as one piece. Its materials must
   * be its own: sharing them would fade other things too.
   */
  add(object: THREE.Object3D): void {
    const materials = new Set<THREE.Material>();
    object.traverse((o) => {
      const m = (o as THREE.Mesh | THREE.Sprite).material;
      if (m)
        for (const x of Array.isArray(m) ? m : [m]) {
          materials.add(x);
          // Its realistic stand-in fades with it (see realLook).
          const real = realOf(x);
          if (real) materials.add(real);
        }
    });
    this.items.push({
      object,
      box: null,
      materials: [...materials].map((material) => ({
        material,
        opacity: material.opacity,
        transparent: material.transparent,
        depthWrite: material.depthWrite,
        outlined: outlineOf(material).visible !== false,
      })),
      opacity: 1,
    });
  }

  /** Is this one at all see-through just now? */
  isFaded(object: THREE.Object3D): boolean {
    return this.items.some((item) => item.object === object && item.opacity < 1);
  }

  /** Call once a frame with the camera's position and the point it looks at (the player). */
  update(camera: THREE.Vector3, target: THREE.Vector3, dt: number): void {
    const k = 1 - Math.exp(-dt * FADE_RATE);
    for (const item of this.items) {
      if (!item.box) {
        // Bring the world matrices up to date first: a wall on an upper floor
        // would otherwise be measured as if it stood on the ground.
        item.object.updateWorldMatrix(true, true);
        item.box = new THREE.Box3().setFromObject(item.object);
        // Something overhead that fades while you're through under it, not only right behind it.
        if (item.object.userData.fadeAbove) item.box.min.y = 0;
      }
      const inWay =
        shown(item.object) &&
        (segmentHitsBox(target, camera, item.box) ||
          item.box.distanceToPoint(camera) < NEAR_CAMERA);
      const wanted = inWay ? FADED_OPACITY : 1;
      if (Math.abs(item.opacity - wanted) < 0.002) {
        if (item.opacity === wanted) continue;
        item.opacity = wanted;
      } else item.opacity += (wanted - item.opacity) * k;
      apply(item);
    }
  }
}

function apply(item: Fadeable): void {
  // Faded away: not drawn at all (no ghost, nothing to sort).
  const drawn = item.opacity > 0.01;
  // Only see-through while fading, so a solid wall still sorts and writes depth normally.
  const solid = item.opacity >= 0.999;
  for (const f of item.materials) {
    const m = f.material;
    m.opacity = f.opacity * item.opacity;
    m.visible = drawn;
    m.depthWrite = solid && f.depthWrite;
    const transparent = f.transparent || !solid;
    if (m.transparent !== transparent) {
      m.transparent = transparent;
      m.needsUpdate = true;
    }
    // The outline pass draws its own hull around the mesh; hide it while faded.
    outlineOf(m).visible = solid && f.outlined;
  }
}

/** Visible, and so are all its parents. */
function shown(object: THREE.Object3D): boolean {
  for (let o: THREE.Object3D | null = object; o; o = o.parent) if (!o.visible) return false;
  return true;
}
