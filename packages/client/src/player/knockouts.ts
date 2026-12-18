/**
 * Slapped critters, flying and flat on their backs (see the shared slap.ts). Each one is
 * drawn here on top of wherever it would otherwise be: tumbling head over heels along an
 * arc from where it was hit to where it lands, a bounce, lying flat seeing stars, then
 * getting back up.
 */
import { SLAP_DOWN_MS, SLAP_FLIGHT_MS } from '@chip-chums/shared';
import type { CharacterRig } from '../characters/character';

interface Knockout {
  from: { x: number; z: number };
  to: { x: number; z: number };
  /** When it started (seconds, game clock), and the floor height there. */
  start: number;
  y: number;
  /** Which way they face while flying: back toward whoever slapped them. */
  facing: number;
  /** A little sideways spin, different each time. */
  twist: number;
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
  ): void {
    const facing = Math.atan2(from.x - to.x, from.z - to.z);
    this.active.set(id, { from, to, start: time, y, facing, twist: Math.random() * 2 - 1 });
  }

  /** Down right now (in the air or on the floor). */
  isDown(id: string | null, time: number): boolean {
    if (id === null) return false;
    const k = this.active.get(id);
    return !!k && time - k.start < DOWN;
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
    if (since >= DOWN) {
      this.active.delete(id);
      root.rotation.order = 'XYZ';
      root.rotation.x = root.rotation.z = 0;
      return false;
    }
    root.rotation.order = 'YXZ';
    root.rotation.y = k.facing;
    const at = this.spot(id, time)!;
    if (since < FLIGHT) {
      // Up and over: a full backflip and a bit, with a twist.
      const t = since / FLIGHT;
      root.position.set(at.x, k.y + 4 * ARC * t * (1 - t) + 0.3 * t, at.z);
      root.rotation.x = -t * Math.PI * 2.5;
      root.rotation.z = k.twist * Math.sin(t * Math.PI) * 0.8;
      return true;
    }
    // Landed: a bounce, then flat on the back, then up again.
    const down = since - FLIGHT;
    const bounce = Math.max(0, Math.sin(Math.min(down / 0.35, 1) * Math.PI)) * 0.35;
    const left = DOWN - since;
    const up = left < GET_UP ? 1 - left / GET_UP : 0;
    root.position.set(at.x, k.y + 0.25 * (1 - up) + bounce, at.z);
    root.rotation.x = (-Math.PI / 2) * (1 - up * up);
    root.rotation.z = 0;
    return true;
  }
}
