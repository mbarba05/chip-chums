/**
 * Fans in the grandstands: a few always out watching, and a crowd whenever a
 * race is on, who cheer it home. Only for show (the server doesn't know about
 * them), so a player sitting down on a fan's seat just takes it: that fan
 * stays home.
 */
import {
  CASINO_BACK,
  GRANDSTANDS,
  STAND_SEATS,
  lookFor,
  standRow,
  type Grandstand,
  type LoungeSeat,
} from '@chip-chums/shared';
import * as THREE from 'three';
import { buildCharacter, type CharacterRig } from '../characters/character';

/** A place with stands to watch from: one of the speedway's tracks, or Chip Downs. */
export type Watched = Grandstand['track'];

/** How many fans fill each track's stands for a race, and how many come anyway. */
const CROWDS: Record<Watched, { crowd: number; regulars: number }> = {
  oval: { crowd: 28, regulars: 6 },
  // Chip Downs, the horse track: a good few between races, and a lively stand, with room to
  // sit, while one runs.
  downs: { crowd: 44, regulars: 16 },
  dirt: { crowd: 12, regulars: 3 },
  ridge: { crowd: 12, regulars: 3 },
  pretzel: { crowd: 14, regulars: 3 },
};
/** Close enough to see them (the fog hides them past this). */
const SEEN_FROM = 110;
/**
 * Chip Downs is right behind the casino, close enough to count as near from the front
 * steps, but the building hides it: its crowd (dozens of critters, a lot to draw) shows only
 * from the back of the casino, by the back door, or out there.
 */
function inSight(track: Watched, viewer: { x: number; z: number }): boolean {
  return track !== 'downs' || viewer.z < CASINO_BACK + 4;
}

/** Seats are a cushion's height; a sitting critter rests this far below it. */
const SIT_DROP = 0.53;

interface Fan {
  rig: CharacterRig;
  seat: LoungeSeat;
  regular: boolean;
  track: Watched;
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
  /** The middle of each track's stands: fans show only when you're near them. */
  private readonly centers = new Map<Watched, THREE.Vector3>();

  constructor() {
    this.group.name = 'speedway-fans';
    const random = seeded(4242);
    for (const track of Object.keys(CROWDS) as Watched[]) {
      const stands = GRANDSTANDS.filter((s) => s.track === track);
      const seats = STAND_SEATS.filter((seat) =>
        stands.some((s) => standRow(s, seat.x, seat.z) >= 0),
      );
      // Shuffle the seats, the same way every time.
      for (let i = seats.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [seats[i], seats[j]] = [seats[j]!, seats[i]!];
      }
      const { crowd, regulars } = CROWDS[track];
      for (const [i, seat] of seats.slice(0, crowd).entries()) {
        const rig = buildCharacter(lookFor(random));
        // A stand full of critters, each drawn again into the shadow map, costs too much
        // frame rate for shadows you'd hardly see under the stand's roof.
        rig.root.traverse((o) => (o.castShadow = false));
        rig.root.position.set(seat.x, 0, seat.z);
        rig.root.rotation.y = seat.rotY;
        rig.setSitting(true, seat.height - SIT_DROP);
        this.group.add(rig.root);
        this.fans.push({ rig, seat, track, regular: i < regulars, nextAt: random() * 4 });
      }
      const box = new THREE.Box3();
      for (const s of seats) box.expandByPoint(new THREE.Vector3(s.x, 0, s.z));
      this.centers.set(track, box.getCenter(new THREE.Vector3()));
    }
  }

  /** Further than usual from up in an aircraft (and over the roofs): this many times. */
  farther = 1;

  /**
   * Per frame. `race`: what's on at a track (cheering while they race, a wave now and
   * then while the grid fills). `taken`: seats players are sitting on.
   */
  update(
    time: number,
    viewer: { x: number; z: number },
    race: (track: Watched) => 'racing' | 'waiting' | null,
    taken: ReadonlySet<string>,
  ): void {
    const near = new Set<Watched>();
    for (const [track, c] of this.centers)
      if (
        Math.hypot(viewer.x - c.x, viewer.z - c.z) < SEEN_FROM * this.farther &&
        (this.farther > 1 || inSight(track, viewer))
      )
        near.add(track);
    this.group.visible = near.size > 0;
    if (!near.size) return;
    const on = new Map([...near].map((t) => [t, race(t)]));
    for (const fan of this.fans) {
      const state = on.get(fan.track);
      const visible = near.has(fan.track) && (fan.regular || !!state) && !taken.has(fan.seat.id);
      fan.rig.root.visible = visible;
      if (!visible) continue;
      if (state && time >= fan.nextAt) {
        fan.rig.playEmote(state === 'racing' && Math.random() < 0.7 ? 'cheer' : 'wave', time);
        fan.nextAt = time + (state === 'racing' ? 1.5 + Math.random() * 3 : 4 + Math.random() * 6);
      }
      fan.rig.animate(time, 0);
    }
  }
}
