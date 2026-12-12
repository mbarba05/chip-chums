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
  wallPadding: 0.35,
  sensitivity: 0.005,
  zoomStep: 1.15,
} as const;

export interface OrbitState {
  yaw: number;
  pitch: number;
  distance: number;
}

/** Apply a mouse drag and wheel steps, respecting the limits. Pure, for testing. */
export function applyLook(state: OrbitState, dx: number, dy: number, wheel: number): OrbitState {
  const L = CAMERA_LIMITS;
  return {
    yaw: state.yaw - dx * L.sensitivity,
    pitch: Math.min(L.maxPitch, Math.max(L.minPitch, state.pitch + dy * L.sensitivity)),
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

export class OrbitCamera {
  state: OrbitState = { yaw: 0, pitch: 0.45, distance: 9 };
  private readonly target = new THREE.Vector3();
  private readonly raycaster = new THREE.Raycaster();
  private currentDistance = this.state.distance;

  constructor(
    readonly camera: THREE.PerspectiveCamera,
    private readonly blockers: THREE.Object3D[],
    private readonly floorY = 0.3,
  ) {}

  look(dx: number, dy: number, wheel: number): void {
    this.state = applyLook(this.state, dx, dy, wheel);
  }

  update(focus: THREE.Vector3, dt: number): void {
    // Smoothly follow the focus point so walking feels soft, not rigid.
    this.target.lerp(focus, 1 - Math.exp(-dt * 14));
    if (this.target.distanceToSquared(focus) > 100) this.target.copy(focus);

    const dir = orbitOffset(this.state.yaw, this.state.pitch, 1);
    let wanted = this.state.distance;

    // Pull the camera in front of any wall between it and the player.
    this.raycaster.set(this.target, dir);
    this.raycaster.far = wanted;
    const hit = this.raycaster.intersectObjects(this.blockers, false)[0];
    if (hit) wanted = Math.max(0.6, hit.distance - CAMERA_LIMITS.wallPadding);

    // Snap in immediately when blocked, ease back out afterwards.
    this.currentDistance =
      wanted < this.currentDistance
        ? wanted
        : THREE.MathUtils.lerp(this.currentDistance, wanted, 1 - Math.exp(-dt * 6));

    const pos = this.target.clone().addScaledVector(dir, this.currentDistance);
    pos.y = Math.max(this.floorY, pos.y);
    this.camera.position.copy(pos);
    this.camera.lookAt(this.target);
  }
}
