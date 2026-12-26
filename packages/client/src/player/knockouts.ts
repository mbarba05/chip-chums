/**
 * Slapped critters, flying and flat on their backs (see the shared slap.ts). Each one is
 * drawn here on top of wherever it would otherwise be, as a floppy ragdoll: knocked off
 * their feet backwards along an arc, limbs flailing, a thump and a bounce, arms and legs
 * flopping out and settling spread-eagled, seeing stars, then getting back up.
 */
import { SLAP_DOWN_MS, SLAP_FLIGHT_MS } from '@chip-chums/shared';
import type * as THREE from 'three';
import type { CharacterRig } from '../characters/character';
import { ARM_OUT, ELBOW_REST } from '../characters/gait';

interface Knockout {
  from: { x: number; z: number };
  to: { x: number; z: number };
  /** When it started (seconds, game clock), and the floor height there. */
  start: number;
  y: number;
  /** Which way they face while flying: back toward whoever slapped them. */
  facing: number;
  /** A little sideways roll, different each time (−1..1). */
  twist: number;
  /** How long they're down altogether (s). */
  down: number;
  /** Per-limb randomness so no two falls flop the same. */
  seed: number[];
}

const FLIGHT = SLAP_FLIGHT_MS / 1000;
const DOWN = SLAP_DOWN_MS / 1000;
/** The last part of being down: getting back up. */
const GET_UP = 0.45;
/** How high the arc goes (m). */
const ARC = 1.8;

export class Knockouts {
  private readonly active = new Map<string, Knockout>();

  start(
    id: string,
    from: { x: number; z: number },
    to: { x: number; z: number },
    time: number,
    y: number,
    down = DOWN,
  ): void {
    const facing = Math.atan2(from.x - to.x, from.z - to.z);
    this.active.set(id, {
      from,
      to,
      start: time,
      y,
      facing,
      down,
      twist: Math.random() * 2 - 1,
      seed: Array.from({ length: 6 }, () => Math.random()),
    });
  }

  /** Down right now (in the air or on the floor). */
  isDown(id: string | null, time: number): boolean {
    if (id === null) return false;
    const k = this.active.get(id);
    return !!k && time - k.start < k.down;
  }

  /** Where they are along the flight now (for the camera to follow, if it's you). */
  spot(id: string | null, time: number): { x: number; z: number } | null {
    if (id === null) return null;
    const k = this.active.get(id);
    if (!k) return null;
    const t = Math.min(1, (time - k.start) / FLIGHT);
    const e = 1 - (1 - t) ** 2;
    return { x: k.from.x + (k.to.x - k.from.x) * e, z: k.from.z + (k.to.z - k.from.z) * e };
  }

  /** Draw them flying or lying, over whatever pose they had. False once they're back up. */
  apply(id: string | null, rig: CharacterRig, time: number): boolean {
    if (id === null) return false;
    const k = this.active.get(id);
    if (!k) return false;
    const root = rig.root;
    const since = time - k.start;
    rig.wince(time);
    if (since >= k.down) {
      this.active.delete(id);
      root.rotation.order = 'XYZ';
      root.rotation.x = root.rotation.z = 0;
      for (const leg of rig.legs) leg.rotation.z = 0;
      rig.head.rotation.set(0, 0, 0);
      return false;
    }
    root.rotation.order = 'YXZ';
    root.rotation.y = k.facing;
    const at = this.spot(id, time)!;
    const [a, b, c, d, e, f] = k.seed as [number, number, number, number, number, number];
    // How spread-eagled the limbs are: flung out in the air, a flop on landing, settling.
    let fling: number;
    let wobble: number;
    if (since < FLIGHT) {
      // Knocked clean off the feet: tipping over backwards (a little past flat, then back),
      // rolling a bit to one side, limbs whipping about.
      const t = since / FLIGHT;
      root.position.set(at.x, k.y + 4 * ARC * t * (1 - t) + 0.25 * t, at.z);
      root.rotation.x = (-Math.PI / 2) * Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.5) * 1.1;
      root.rotation.z = k.twist * Math.sin(t * Math.PI) * 0.6;
      fling = Math.min(1, t * 4);
      wobble = 1;
      // The head snaps forward from the hit, then lolls back.
      rig.head.rotation.x = 0.7 * Math.sin(Math.min(1, t * 2.5) * Math.PI) - 0.3 * t;
    } else {
      // Thump: a bounce, a small rock side to side, then still. Then back up at the end.
      const down = since - FLIGHT;
      const bounce = Math.max(0, Math.sin(Math.min(down / 0.35, 1) * Math.PI)) * 0.3;
      const left = k.down - since;
      const up = left < GET_UP ? 1 - left / GET_UP : 0;
      const settle = Math.exp(-down * 4);
      root.position.set(at.x, k.y + 0.25 * (1 - up) + bounce, at.z);
      root.rotation.x = (-Math.PI / 2) * (1 - up * up) * (1 - 0.1 * settle);
      root.rotation.z = k.twist * 0.25 * Math.sin(down * 9) * settle * (1 - up);
      fling = (0.75 + 0.25 * settle) * (1 - up);
      wobble = settle;
      // Head flops to one side while lying there.
      rig.head.rotation.x = (-0.25 + 0.3 * Math.sin(down * 11) * settle) * (1 - up);
      rig.head.rotation.z = (k.twist >= 0 ? 0.45 : -0.45) * (1 - settle) * (1 - up);
    }
    // Limbs: thrown out wide plus a wild, damped flail, each its own way.
    const flail = (speed: number, phase: number) => Math.sin(since * speed + phase * 6.28) * wobble;
    const [left, right] = rig.arms as [THREE.Group, THREE.Group];
    left.rotation.z = -(ARM_OUT + (1.6 + 0.4 * a) * fling) + 0.5 * flail(17, a);
    right.rotation.z = ARM_OUT + (1.6 + 0.4 * b) * fling + 0.5 * flail(15, b);
    left.rotation.x = -0.6 * fling * c + 0.7 * flail(13, c);
    right.rotation.x = -0.6 * fling * d + 0.7 * flail(19, d);
    const [hipL, hipR] = rig.legs as [THREE.Group, THREE.Group];
    hipL.rotation.z = -(0.45 + 0.2 * e) * fling + 0.2 * flail(14, e);
    hipR.rotation.z = (0.45 + 0.2 * f) * fling + 0.2 * flail(16, f);
    hipL.rotation.x = -0.5 * fling + 0.5 * flail(12, f);
    hipR.rotation.x = -0.3 * fling + 0.5 * flail(18, e);
    // Elbows and knees flop about too, each only the way it bends.
    rig.elbows.forEach((elbow, i) => {
      elbow.rotation.x = ELBOW_REST - (0.35 + 0.5 * Math.abs(flail(15 + i * 3, a + i))) * fling;
    });
    rig.knees.forEach((knee, i) => {
      knee.rotation.x = ((i ? 0.25 : 0.7) + 0.7 * Math.abs(flail(11 + i * 3, d + i))) * fling;
    });
    return true;
  }
}
