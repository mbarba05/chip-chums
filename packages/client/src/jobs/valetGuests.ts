/**
 * Valet guests, drawn: beside their car at the front doors (keys in hand,
 * waving a valet over), or waiting by the valet stand for their car to come
 * round. The server says which guest is where, in each car's snapshot.
 */
import { VALET_WAIT_SPOT, type CarSnapshot } from '@chip-chums/shared';
import * as THREE from 'three';
import { buildCharacter, type CharacterRig } from '../characters/character';

interface Pose {
  x: number;
  z: number;
  rotY: number;
}

export interface GuestCars {
  ids(): string[];
  get(id: string): CarSnapshot | undefined;
  poseOf(id: string): Pose | undefined;
}

/** How far from the car's middle a guest stands, beside the door on the casino's side. */
const BESIDE = 1.55;

export class ValetGuests {
  private readonly rigs = new Map<string, { rig: CharacterRig; key: string; waveAt: number }>();
  private readonly group = new THREE.Group();

  constructor(scene: THREE.Scene) {
    this.group.name = 'valet-guests';
    scene.add(this.group);
  }

  /** Where a car's guest is standing, if it has one in view. */
  guestAt(carId: string): { x: number; z: number } | undefined {
    const r = this.rigs.get(carId);
    return r ? { x: r.rig.root.position.x, z: r.rig.root.position.z } : undefined;
  }

  update(cars: GuestCars, time: number): void {
    const seen = new Set<string>();
    let waiting = 0;
    for (const id of cars.ids()) {
      const snap = cars.get(id);
      const pose = cars.poseOf(id);
      if (!snap?.guest || !pose) continue;
      seen.add(id);
      const key = JSON.stringify(snap.guest.look);
      let entry = this.rigs.get(id);
      if (!entry || entry.key !== key) {
        if (entry) this.group.remove(entry.rig.root);
        entry = { rig: buildCharacter(snap.guest.look), key, waveAt: time + Math.random() * 3 };
        this.group.add(entry.rig.root);
        this.rigs.set(id, entry);
      }
      const root = entry.rig.root;
      if (snap.guest.where === 'car') {
        // Beside the car, on the doors' side (whichever side has the lower z).
        const lx = Math.cos(pose.rotY);
        const lz = -Math.sin(pose.rotY);
        const side = lz <= 0 ? 1 : -1;
        root.position.set(pose.x + lx * side * BESIDE, 0, pose.z + lz * side * BESIDE);
        root.rotation.y = Math.atan2(pose.x - root.position.x, pose.z - root.position.z) + 0.9;
        // Keys in hand: a wave every few seconds to catch a valet's eye.
        if (time >= entry.waveAt) {
          entry.rig.playEmote('wave', time);
          entry.waveAt = time + 4 + Math.random() * 3;
        }
      } else {
        // In a little queue by the stand, looking out at the drive.
        root.position.set(
          VALET_WAIT_SPOT.x + waiting * 0.9,
          0,
          VALET_WAIT_SPOT.z + (waiting % 2) * 0.4,
        );
        root.rotation.y = 0;
        waiting++;
      }
      entry.rig.animate(time, 0);
    }
    for (const [id, entry] of this.rigs) {
      if (seen.has(id)) continue;
      this.group.remove(entry.rig.root);
      this.rigs.delete(id);
    }
  }
}
