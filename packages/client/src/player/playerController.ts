/**
 * Moves the local player from keyboard input, relative to where the camera
 * is looking (W walks away from the camera, like most third-person games).
 *
 * Movement is predicted locally with the shared stepMovement() rules; the
 * network layer sends the result to the server, which validates it with the
 * same rules.
 */
import { WALK_SPEED, stepMovement, type AreaLayout } from '@chip-chums/shared';
import * as THREE from 'three';
import type { CharacterRig } from '../characters/character';
import type { Input } from '../engine/input';

export class PlayerController {
  x: number;
  z: number;
  /** Facing angle; 0 faces +z. */
  rotY: number;
  speed = 0;
  /** Set while in a menu. */
  frozen = false;
  /** Where the avatar is drawn while seated; x/z keep the spot the player stood up from. */
  private seat: { x: number; z: number; rotY: number } | null = null;

  get seated(): boolean {
    return this.seat !== null;
  }

  /** Where the camera should look: the chair while seated, otherwise the player. */
  get focus(): { x: number; z: number } {
    return this.seat ?? this;
  }

  constructor(
    public rig: CharacterRig,
    private area: AreaLayout,
  ) {
    ({ x: this.x, z: this.z, rotY: this.rotY } = area.spawn);
    this.sync();
  }

  /** Move the player somewhere directly (spawn, server correction, area change). */
  teleport(x: number, z: number, rotY = this.rotY, area = this.area): void {
    this.area = area;
    this.x = x;
    this.z = z;
    this.rotY = rotY;
    this.sync();
  }

  /** Swap the avatar model (e.g. when the look changes in the menu). Returns the old one. */
  setRig(rig: CharacterRig): CharacterRig {
    const old = this.rig;
    this.rig = rig;
    rig.setSitting(this.seat !== null);
    this.sync();
    return old;
  }

  /** Sit in a chair (or stand back up with null). */
  seatAt(seat: { x: number; z: number; rotY: number } | null): void {
    this.seat = seat;
    this.rig.setSitting(seat !== null);
    this.speed = 0;
    this.sync();
  }

  update(input: Input, cameraYaw: number, time: number, dt: number): void {
    const axes = this.frozen || this.seat ? { x: 0, y: 0 } : input.moveAxes();
    let moving = false;
    if (axes.x || axes.y) {
      // Camera-relative: forward points away from the camera.
      const fwd = new THREE.Vector2(-Math.sin(cameraYaw), -Math.cos(cameraYaw));
      const right = new THREE.Vector2(-fwd.y, fwd.x);
      const dir = fwd.multiplyScalar(axes.y).add(right.multiplyScalar(axes.x)).normalize();
      const step = WALK_SPEED * dt;
      const before = { x: this.x, z: this.z };
      ({ x: this.x, z: this.z } = stepMovement(
        this.area,
        this.x,
        this.z,
        dir.x * step,
        dir.y * step,
      ));
      moving = this.x !== before.x || this.z !== before.z;
      // Turn smoothly toward the walking direction.
      const want = Math.atan2(dir.x, dir.y);
      let diff = want - this.rotY;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      this.rotY += diff * Math.min(1, dt * 12);
    }
    this.speed = THREE.MathUtils.lerp(this.speed, moving ? WALK_SPEED : 0, Math.min(1, dt * 10));
    this.sync();
    this.rig.animate(time, this.speed);
  }

  private sync(): void {
    const at = this.seat ?? this;
    this.rig.root.position.set(at.x, 0, at.z);
    this.rig.root.rotation.y = at.rotY;
  }
}
