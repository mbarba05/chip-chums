/**
 * Fans in the grandstands: a few always out watching, and a crowd whenever a
 * race is on, who cheer it home. Only for show (the server doesn't know about
 * them), so a player sitting down on a fan's seat just takes it: that fan
 * stays home.
 */
import { STAND_SEATS, lookFor, type LoungeSeat } from '@chip-chums/shared';
import * as THREE from 'three';
import { buildCharacter, type CharacterRig } from '../characters/character';

/** How many fans fill the stands for a race, and how many come anyway. */
const CROWD = 54;
const REGULARS = 12;
/** Close enough to see them (the fog hides them past this). */
const SEEN_FROM = 110;
/** Seats are a cushion's height; a sitting critter rests this far below it. */
const SIT_DROP = 0.53;

interface Fan {
  rig: CharacterRig;
  seat: LoungeSeat;
  regular: boolean;
  /** When they next cheer or wave. */
  nextAt: number;
}

/** A repeatable random stream, so every player sees the same fans in the same seats. */
function seeded(seed: number): () => number {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

export class SpeedwayFans {
  readonly group = new THREE.Group();
  private readonly fans: Fan[] = [];
  private center = new THREE.Vector3();

  constructor() {
    this.group.name = 'speedway-fans';
    const random = seeded(4242);
    const seats = [...STAND_SEATS];
    // Shuffle the seats, the same way every time.
    for (let i = seats.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [seats[i], seats[j]] = [seats[j]!, seats[i]!];
    }
    for (const [i, seat] of seats.slice(0, CROWD).entries()) {
      const rig = buildCharacter(lookFor(random));
      rig.root.position.set(seat.x, 0, seat.z);
      rig.root.rotation.y = seat.rotY;
      rig.setSitting(true, seat.height - SIT_DROP);
      this.group.add(rig.root);
      this.fans.push({ rig, seat, regular: i < REGULARS, nextAt: random() * 4 });
    }
    const box = new THREE.Box3();
    for (const s of STAND_SEATS) box.expandByPoint(new THREE.Vector3(s.x, 0, s.z));
    box.getCenter(this.center);
  }

  /**
   * Per frame. `race`: what's on at the speedway (cheering while they race, a wave now and
   * then while the grid fills). `taken`: seats players are sitting on.
   */
  update(
    time: number,
    viewer: { x: number; z: number },
    race: 'racing' | 'waiting' | null,
    taken: ReadonlySet<string>,
  ): void {
    const near = Math.hypot(viewer.x - this.center.x, viewer.z - this.center.z) < SEEN_FROM;
    this.group.visible = near;
    if (!near) return;
    for (const fan of this.fans) {
      const visible = (fan.regular || race !== null) && !taken.has(fan.seat.id);
      fan.rig.root.visible = visible;
      if (!visible) continue;
      if (race && time >= fan.nextAt) {
        fan.rig.playEmote(race === 'racing' && Math.random() < 0.7 ? 'cheer' : 'wave', time);
        fan.nextAt = time + (race === 'racing' ? 1.5 + Math.random() * 3 : 4 + Math.random() * 6);
      }
      fan.rig.animate(time, 0);
    }
  }
}
