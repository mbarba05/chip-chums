/**
 * Police officers out of their cars: running after you, having a look round an alarm, or on
 * the way back to the car. The server moves them; this draws them.
 */
import { seabed, type OfficerSnapshot } from '@chip-chums/shared';
import type * as THREE from 'three';
import { showBubble } from '../characters/bubble';
import { buildCharacter, type CharacterRig } from '../characters/character';
import { SnapshotBuffer } from '../net/interpolation';
import { officerLook } from '../world/carFleet';
import { gunModel } from '../player/gunplay';

const SHOUTS: Partial<Record<OfficerSnapshot['doing'], string[]>> = {
  shoot: ['Drop it!', 'Last warning!', 'Hold still!'],
  chase: ['Freeze!', 'Stop right there!', 'Paws where I can see them!', 'Get back here!'],
  grab: ['Gotcha!', 'You’re coming with me!'],
  look: ['Now, what’s all this?', 'Who set that off?'],
};

interface Officer {
  rig: CharacterRig;
  buffer: SnapshotBuffer;
  doing: OfficerSnapshot['doing'] | null;
}

export class Officers {
  private readonly out = new Map<string, Officer>();

  constructor(private readonly scene: THREE.Scene) {}

  /** Everyone who's out of their car now. */
  set(officers: OfficerSnapshot[], now: number): void {
    const here = new Set(officers.map((o) => o.id));
    for (const id of [...this.out.keys()]) if (!here.has(id)) this.remove(id);
    for (const { id, x, z, rotY, doing } of officers) {
      let o = this.out.get(id);
      if (!o) {
        o = { rig: buildCharacter(officerLook(id)), buffer: new SnapshotBuffer(), doing: null };
        o.rig.setMood('angry');
        o.rig.root.position.set(x, 0, z);
        o.rig.root.rotation.y = rotY;
        this.scene.add(o.rig.root);
        this.out.set(id, o);
      }
      o.buffer.push({ t: now, x, z, rotY });
      if (doing === o.doing) continue;
      if (o.doing === 'down') {
        // Back upright (the knockout animation tipped and splayed them).
        const { root, legs, head } = o.rig;
        root.rotation.order = 'XYZ';
        root.rotation.x = root.rotation.z = 0;
        for (const leg of legs) leg.rotation.z = 0;
        head.rotation.set(0, 0, 0);
        o.buffer.reset({ t: now, x, z, rotY });
      }
      // Gun out to shoot, and away again once they're down or done.
      const armed = doing === 'shoot';
      if (armed !== (o.doing === 'shoot')) {
        o.rig.hold(armed ? gunModel('pistol') : null);
        o.rig.setStance(0, armed);
      }
      o.doing = doing;
      const lines = SHOUTS[doing];
      if (lines) showBubble(o.rig.root, { text: lines[Math.floor(Math.random() * lines.length)]! });
    }
  }

  update(now: number, time: number): void {
    for (const { rig, buffer, doing } of this.out.values()) {
      // (Down: the knockout animation has them.)
      const pose = doing === 'down' ? undefined : buffer.sample(now);
      if (!pose) continue;
      rig.root.position.set(pose.x, seabed(pose.x, pose.z), pose.z);
      rig.root.rotation.y = pose.rotY;
      rig.animate(time, pose.speed);
    }
  }

  rig(id: string): CharacterRig | undefined {
    return this.out.get(id)?.rig;
  }

  /** Everyone on their feet. */
  standing(): Array<{ id: string; x: number; y: number; z: number }> {
    return [...this.out]
      .filter(([, o]) => o.doing !== 'down')
      .map(([id, { rig }]) => ({ id, x: rig.root.position.x, y: 0, z: rig.root.position.z }));
  }

  downIds(): string[] {
    return [...this.out].filter(([, o]) => o.doing === 'down').map(([id]) => id);
  }

  /** The nearest one on their feet and in reach. */
  nearest(x: number, z: number, reach: number): { id: string; d: number } | null {
    let best: { id: string; d: number } | null = null;
    for (const [id, { rig, doing }] of this.out) {
      const d = Math.hypot(rig.root.position.x - x, rig.root.position.z - z);
      if (doing !== 'down' && d <= reach && (!best || d < best.d)) best = { id, d };
    }
    return best;
  }

  clear(): void {
    for (const id of [...this.out.keys()]) this.remove(id);
  }

  private remove(id: string): void {
    const o = this.out.get(id);
    if (o) this.scene.remove(o.rig.root);
    this.out.delete(id);
  }
}
