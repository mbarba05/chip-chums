/**
 * Third-person orbit camera.
 *
 * The camera circles a target (the player's head) at a yaw/pitch/distance.
 * Mouse drag changes yaw AND pitch (so you can look up at the neon sign or
 * down at the cards), the wheel zooms, and the camera is pulled in when a
 * wall is between it and the player so it never clips outside the room.
 */
import * as THREE from 'three';

export const CAMERA_LIMITS = {
  /** Radians above the horizon. Negative looks up from below eye level. */
  minPitch: -0.35,
  maxPitch: 1.35,
  minDistance: 2.5,
  maxDistance: 16,
  /** Keep this far from any wall the camera would hit. */
  wallPadding: 0.45,
  sensitivity: 0.005,
  zoomStep: 1.15,
} as const;

export interface OrbitState {
  yaw: number;
  pitch: number;
  distance: number;
}

/**
 * Nothing closer to the camera than this is drawn (meters). The further out it starts, the
 * finer the depth picture is everywhere else, so thin things (paint on a road, a sign on a
 * wall) don't flicker through each other in the distance. A fixed shot can be right up close,
 * like looking down a blaster's sights.
 */
export const NEAR = { orbit: 0.3, shot: 0.1 } as const;

/** Apply a mouse drag and wheel steps, respecting the limits. Pure, for testing. */
export function applyLook(
  state: OrbitState,
  dx: number,
  dy: number,
  wheel: number,
  minPitch: number = CAMERA_LIMITS.minPitch,
): OrbitState {
  const L = CAMERA_LIMITS;
  return {
    yaw: state.yaw - dx * L.sensitivity,
    pitch: Math.min(L.maxPitch, Math.max(minPitch, state.pitch + dy * L.sensitivity)),
    distance: Math.min(
      L.maxDistance,
      Math.max(L.minDistance, state.distance * L.zoomStep ** wheel),
    ),
  };
}

/** Offset from the target to the camera for a given orbit. Yaw 0 puts the camera at +z (behind a player facing -z). */
export function orbitOffset(yaw: number, pitch: number, distance: number): THREE.Vector3 {
  const flat = Math.cos(pitch) * distance;
  return new THREE.Vector3(Math.sin(yaw) * flat, Math.sin(pitch) * distance, Math.cos(yaw) * flat);
}

/** A fixed camera shot, e.g. the view of a table while seated. */
export interface CameraShot {
  position: THREE.Vector3;
  lookAt: THREE.Vector3;
}

/** Seconds to swoop between the orbit camera and a fixed shot. */
export const SHOT_BLEND_SECONDS = 0.8;

const smoothstep = (t: number) => t * t * (3 - 2 * t);

export class OrbitCamera {
  state: OrbitState = { yaw: 0, pitch: 0.45, distance: 9 };
  private readonly target = new THREE.Vector3();
  private readonly pivot = new THREE.Vector3();
  private readonly raycaster = new THREE.Raycaster();
  private currentDistance = this.state.distance;
  private shot: CameraShot | null = null;
  /** Last shot used, kept while blending back out to the orbit. */
  private lastShot: CameraShot | null = null;
  /** 0 = pure orbit camera, 1 = pure fixed shot. */
  private blend = 0;

  /**
   * While set, how far the camera may go from the focus in a direction (e.g. to stay inside a
   * shop rather than out through its front wall).
   */
  reach: ((from: THREE.Vector3, dir: THREE.Vector3) => number) | null = null;

  /** Swoop to a fixed shot (or back to the orbit camera with null). */
  setShot(shot: CameraShot | null): void {
    this.shot = shot;
    if (shot) this.lastShot = shot;
  }

  /** Let go of a shot, unless something else has the camera by now. */
  dropShot(shot: CameraShot): void {
    if (this.shot === shot) this.shot = null;
  }

  /** True while showing (or blending into) a fixed shot. */
  get inShot(): boolean {
    return this.shot !== null;
  }

  constructor(
    readonly camera: THREE.PerspectiveCamera,
    private readonly blockers: THREE.Object3D[],
    private readonly floorY = 0.3,
  ) {}

  /**
   * How far up you can look (most negative pitch). The usual camera behind you stops a little
   * above the horizon; first person (paintball) lets you look almost straight up.
   */
  minPitch: number = CAMERA_LIMITS.minPitch;

  look(dx: number, dy: number, wheel: number): void {
    this.state = applyLook(this.state, dx, dy, wheel, this.minPitch);
  }

  /** Back to the usual limit (and inside it). */
  resetLookLimit(): void {
    this.minPitch = CAMERA_LIMITS.minPitch;
    this.state.pitch = Math.max(this.minPitch, this.state.pitch);
  }

  /** Over the left shoulder, the side it's held (a gun's out): 0 not, 1 close in to aim. Eased toward. */
  shoulder = 0;
  private side = 0;

  update(focus: THREE.Vector3, dt: number): void {
    // Smoothly follow the focus point so walking feels soft, not rigid.
    this.target.lerp(focus, 1 - Math.exp(-dt * 14));
    if (this.target.distanceToSquared(focus) > 100) this.target.copy(focus);

    const dir = orbitOffset(this.state.yaw, this.state.pitch, 1);
    this.side += (this.shoulder - this.side) * Math.min(1, dt * 10);
    if (this.side > 0.01) {
      // The view slides to that side, so you're not standing in front of the crosshair.
      const { yaw } = this.state;
      const over = 1.15 * Math.min(1, this.side * 1.6);
      this.pivot.set(-Math.cos(yaw) * over, 0.15 * this.side, Math.sin(yaw) * over);
    } else this.pivot.set(0, 0, 0);
    this.target.add(this.pivot);
    let wanted = THREE.MathUtils.lerp(
      this.state.distance,
      Math.min(this.state.distance, 4.6),
      this.side,
    );
    if (this.reach) wanted = Math.max(0.6, Math.min(wanted, this.reach(this.target, dir)));

    // Pull the camera in front of any wall between it and the player. Looking
    // down, a floor slab counts as a wall too; looking up, ceilings are handled
    // below, by lowering the camera instead of zooming in.
    const up = dir.y > 0;
    const walls = this.blockers.filter((b) => shown(b) && !(up && isCeiling(b)));
    this.raycaster.set(this.target, dir);
    this.raycaster.far = wanted;
    const hit = this.raycaster.intersectObjects(walls, false)[0];
    if (hit) wanted = Math.max(0.6, hit.distance - CAMERA_LIMITS.wallPadding);

    // Snap in immediately when blocked, ease back out afterwards.
    this.currentDistance =
      wanted < this.currentDistance
        ? wanted
        : THREE.MathUtils.lerp(this.currentDistance, wanted, 1 - Math.exp(-dt * 6));

    const pos = this.target.clone().addScaledVector(dir, this.currentDistance);
    pos.y = Math.max(this.floorY, pos.y);
    // Under a ceiling, slide along it: the camera stays in the room, as far back as before.
    if (up) {
      const ceilings = this.blockers.filter((b) => shown(b) && isCeiling(b));
      this.raycaster.far = this.currentDistance;
      const above = this.raycaster.intersectObjects(ceilings, false)[0];
      if (above) pos.y = Math.min(pos.y, ceilingCap(above.point.y, this.target.y));
    }

    // Blend toward (or away from) a fixed shot with an ease-in-out curve.
    const step = dt / SHOT_BLEND_SECONDS;
    this.blend = THREE.MathUtils.clamp(this.blend + (this.shot ? step : -step), 0, 1);
    const look = this.target.clone();
    if (this.blend > 0 && this.lastShot) {
      const k = smoothstep(this.blend);
      pos.lerp(this.lastShot.position, k);
      look.lerp(this.lastShot.lookAt, k);
    }
    this.target.sub(this.pivot);
    this.camera.position.copy(pos);
    this.camera.lookAt(look);
    const near = this.blend > 0 ? NEAR.shot : NEAR.orbit;
    if (this.camera.near !== near) {
      this.camera.near = near;
      this.camera.updateProjectionMatrix();
    }
  }
}

/** Visible, and so are all its parents. */
/**
 * How far a ray from `from` going `dir` runs before it leaves a box on the ground (x and z),
 * less some padding: how far back a camera can sit and stay in a room.
 */
export function reachInBox(
  box: { minX: number; maxX: number; minZ: number; maxZ: number },
  from: { x: number; z: number },
  dir: { x: number; z: number },
  padding: number = CAMERA_LIMITS.wallPadding,
): number {
  let t = Infinity;
  if (dir.x > 1e-6) t = Math.min(t, (box.maxX - from.x) / dir.x);
  if (dir.x < -1e-6) t = Math.min(t, (box.minX - from.x) / dir.x);
  if (dir.z > 1e-6) t = Math.min(t, (box.maxZ - from.z) / dir.z);
  if (dir.z < -1e-6) t = Math.min(t, (box.minZ - from.z) / dir.z);
  return Math.max(0, t - padding);
}

/** Ceilings (and the floor slabs whose undersides they are) are tagged `userData.ceiling`. */
function isCeiling(object: THREE.Object3D): boolean {
  return object.userData.ceiling === true;
}

/**
 * How high the camera may go under a ceiling at `ceilingY`: a little below it,
 * but never below the player's eyes (`focusY`), so it still looks down.
 */
export function ceilingCap(ceilingY: number, focusY: number): number {
  return Math.max(focusY + 0.2, ceilingY - CAMERA_LIMITS.wallPadding);
}

function shown(object: THREE.Object3D): boolean {
  for (let o: THREE.Object3D | null = object; o; o = o.parent) if (!o.visible) return false;
  return true;
}
