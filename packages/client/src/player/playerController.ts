/**
 * Moves the local player from keyboard input, relative to where the camera
 * is looking (W walks away from the camera, like most third-person games).
 *
 * Movement is predicted locally with the shared stepMovement() rules; the
 * network layer sends the result to the server, which validates it with the
 * same rules.
 */
import {
  ROOF_LEVEL,
  SPRINT_SPEED,
  WALK_SPEED,
  FLOAT,
  SEA_Y,
  floorHeight,
  bridgeStops,
  feetAt,
  heightAt,
  paceInSea,
  stepMovement,
  swimming,
  type AreaLayout,
} from '@chip-chums/shared';
import * as THREE from 'three';
import type { CharacterRig } from '../characters/character';
import type { Input } from '../engine/input';
import { JUMP_SECONDS, jumpOffset } from './jump';

/** How long the avatar takes to slide into or out of a chair. */
const GLIDE_SECONDS = 0.35;

/** Creeping, crouched: this share of walking pace. */
const CROUCH_SPEED = 0.5;
/** Aiming down the sights: this share of walking pace. */
const AIM_SPEED = 0.65;

export class PlayerController {
  x: number;
  z: number;
  /** Facing angle; 0 faces +z. */
  rotY: number;
  /** Which floor we're on (0 is the ground floor). */
  level = 0;
  speed = 0;
  /** Set while in a menu. */
  frozen = false;
  /** Walking speed multiplier (drinks slow you down; 0 while napping). */
  speedScale = 1;
  /** Bends the walking direction, in radians (drunk wandering). */
  wander = 0;
  /** Where the avatar is drawn while seated; x/z keep the spot the player stood up from. */
  private seat: { x: number; y?: number; z: number; rotY: number; lift?: number } | null = null;
  /** In-progress glide into or out of a chair (t: 0 → 1). */
  private glide: { x: number; z: number; rotY: number; t: number } | null = null;
  /** When the current jump started (seconds), or -Infinity. */
  private jumpedAt = -Infinity;
  private now = 0;

  get seated(): boolean {
    return this.seat !== null;
  }

  /** Where the camera should look: the chair while seated, otherwise the player (not the hop). */
  get focus(): { x: number; y: number; z: number } {
    const at = this.seat ?? this;
    const y = this.seat?.y ?? this.groundY();
    // (Swimming, your feet hang well down: the camera follows your head.)
    return { x: at.x, y: this.inDeep ? Math.max(y, SEA_Y - 0.8) : y, z: at.z };
  }

  /** Up in the air (flying, or under a parachute): how high. */
  aloft: number | null = null;

  /** At the wheel: how high the car is. */
  riding: number | null = null;

  /** Out of your depth, and swimming. */
  get inDeep(): boolean {
    return (
      this.level === 0 &&
      Boolean(this.area.outdoors) &&
      !this.seat &&
      this.aloft === null &&
      this.riding === null &&
      swimming(this.x, this.z)
    );
  }

  /** Off the pier: in the air until you hit the water. */
  private diving = false;
  /** You've just gone in. */
  onSplash: () => void = () => {};
  dive(from: number): void {
    this.dropping = from - heightAt(this.area, this.x, this.z, this.level);
    this.diving = true;
    this.sync();
  }

  /** Stepping down off a taller roof (or diving): still this far up, on the way down. */
  private dropping = 0;
  private wasY = 0;

  /** Height of the floor (or step) under us. */
  private groundY(): number {
    const up = this.aloft ?? this.riding;
    if (up !== null) return up;
    return this.seat
      ? floorHeight(this.area, this.level)
      : feetAt(this.area, this.x, this.z, this.level, this.rig.root.position.y) + this.dropping;
  }

  /** Fall from one roof to the next, rather than being there at once. */
  private drop(dt: number): void {
    const up = this.level === ROOF_LEVEL && this.aloft === null;
    const y = up ? heightAt(this.area, this.x, this.z, this.level) : 0;
    if (this.diving && this.dropping <= FLOAT) {
      this.diving = false;
      this.onSplash();
    }
    if (!up && this.dropping > 0 && this.inDeep) {
      // Quick through the air, then slowed by the water.
      this.dropping = Math.max(0, this.dropping - (this.diving ? 5 : 2.5) * dt);
      return;
    }
    if (!up) this.dropping = 0;
    else if (this.wasY - y > 0.8) this.dropping += this.wasY - y;
    this.dropping = Math.max(0, this.dropping - 11 * dt);
    this.wasY = y;
  }

  /** Start a hop. False if we can't right now (seated, mid-air, frozen). */
  jump(): boolean {
    if (this.seat || this.frozen || this.inDeep || this.now - this.jumpedAt < JUMP_SECONDS)
      return false;
    this.jumpedAt = this.now;
    return true;
  }

  constructor(
    public rig: CharacterRig,
    private area: AreaLayout,
  ) {
    ({ x: this.x, z: this.z, rotY: this.rotY } = area.spawn);
    this.sync();
  }

  /** Move the player somewhere directly (spawn, server correction, area change). */
  teleport(x: number, z: number, rotY = this.rotY, level = 0, area = this.area): void {
    this.area = area;
    this.x = x;
    this.z = z;
    this.rotY = rotY;
    this.level = level;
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

  /** Sit in a chair (or stand back up with null). The avatar glides there. */
  seatAt(seat: { x: number; y?: number; z: number; rotY: number; lift?: number } | null): void {
    const p = this.rig.root.position;
    this.glide = { x: p.x, z: p.z, rotY: this.rig.root.rotation.y, t: 0 };
    this.seat = seat;
    this.rig.setSitting(seat !== null, seat?.lift);
    this.speed = 0;
    this.sync();
  }

  update(input: Input, cameraYaw: number, time: number, dt: number): void {
    this.now = time;
    const axes = this.frozen || this.seat ? { x: 0, y: 0 } : input.moveAxes();
    let moving = false;
    if (axes.x || axes.y) {
      // Camera-relative: forward points away from the camera.
      const fwd = new THREE.Vector2(-Math.sin(cameraYaw), -Math.cos(cameraYaw));
      const right = new THREE.Vector2(-fwd.y, fwd.x);
      const dir = fwd
        .multiplyScalar(axes.y)
        .add(right.multiplyScalar(axes.x))
        .normalize()
        .rotateAround(new THREE.Vector2(), this.wander);
      const step = this.pace(input) * dt;
      const before = { x: this.x, z: this.z };
      ({
        x: this.x,
        z: this.z,
        level: this.level,
      } = stepMovement(this.area, this.x, this.z, dir.x * step, dir.y * step, this.level));
      // Not through the Pretzel's bridge's walls, or over its parapets.
      const at = { x: this.x, z: this.z, rotY: 0 };
      if (this.level === 0 && this.area.outdoors && bridgeStops(before, at, this.groundY(), 0.6))
        Object.assign(this, before);
      moving = this.x !== before.x || this.z !== before.z;
      // Turn smoothly toward the walking direction.
      const want = Math.atan2(dir.x, dir.y);
      let diff = want - this.rotY;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      this.rotY += diff * Math.min(1, dt * 12);
    }
    if (this.facing !== null && !this.seat) {
      const diff = this.facing - this.rotY;
      this.rotY += Math.atan2(Math.sin(diff), Math.cos(diff)) * Math.min(1, dt * 25);
    }
    this.drop(dt);
    const target = moving ? this.pace(input) : 0;
    this.speed = THREE.MathUtils.lerp(this.speed, target, Math.min(1, dt * 10));
    if (this.glide) {
      this.glide.t += dt / GLIDE_SECONDS;
      if (this.glide.t >= 1) this.glide = null;
    }
    this.sync();
    this.rig.setAir(this.diving ? 0.35 : jumpOffset(this.now - this.jumpedAt));
    this.rig.setSwim(this.inDeep && !this.diving);
    this.rig.animate(time, this.speed);
  }

  /** Facing this way whichever way we walk (a gun's up), or null. */
  facing: number | null = null;
  /** Out of breath (or too hurt) to run: walking only. */
  canSprint = true;
  /** Crouched (in paintball): creeping along. */
  crouching = false;
  /** Aiming down the sights (in paintball): careful steps. */
  aiming = false;

  /** How fast we move now: walking, or running with Shift held (drinks slow both). */
  private pace(input: Input): number {
    if (this.crouching) return WALK_SPEED * CROUCH_SPEED * this.speedScale;
    if (this.aiming) return WALK_SPEED * AIM_SPEED * this.speedScale;
    const fast = input.sprinting && this.canSprint;
    const pace = fast ? SPRINT_SPEED : WALK_SPEED;
    const wet = this.level === 0 && this.area.outdoors;
    return (wet ? paceInSea(this.x, this.z, pace, fast, !this.canSprint) : pace) * this.speedScale;
  }

  private sync(): void {
    const at = this.seat ?? this;
    const y = this.seat?.y ?? this.groundY() + jumpOffset(this.now - this.jumpedAt);
    const g = this.glide;
    if (g && g.t < 1) {
      const k = g.t * g.t * (3 - 2 * g.t);
      const turn = Math.atan2(Math.sin(at.rotY - g.rotY), Math.cos(at.rotY - g.rotY));
      this.rig.root.position.set(g.x + (at.x - g.x) * k, y, g.z + (at.z - g.z) * k);
      this.rig.root.rotation.y = g.rotY + turn * k;
      return;
    }
    this.rig.root.position.set(at.x, y, at.z);
    this.rig.root.rotation.y = at.rotY;
  }
}
