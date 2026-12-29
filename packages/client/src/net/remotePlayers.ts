/**
 * Everyone else in the lobby: builds their avatar, gives them a name tag and
 * moves them smoothly using snapshot interpolation.
 */
import {
  floorHeight,
  feetAt,
  swimming,
  type AreaLayout,
  type Avatar,
  type JobId,
  type PlayerSnapshot,
  wornLook,
} from '@chip-chums/shared';
import * as THREE from 'three';
import { buildCharacter, type CharacterRig } from '../characters/character';
import { jumpOffset } from '../player/jump';
import { FONT, PALETTE, canvasTexture, noOutline } from '../style/toon';
import { SnapshotBuffer } from './interpolation';

interface Remote {
  rig: CharacterRig;
  buffer: SnapshotBuffer;
  /** Set while seated: the avatar is placed in a chair instead of interpolated. */
  seat: { x: number; y?: number; z: number; rotY: number; lift?: number } | null;
  npc: boolean;
  name: string;
  /** Floor they're on, from the latest update. */
  level: number;
  /** When their last jump started (seconds). */
  jumpedAt: number;
  /** How high their feet were last (see feetAt). */
  feet: number;
  /** Their own look, and the job they're on a shift at (they wear its uniform over the look). */
  avatar: Avatar;
  job: JobId | null;
}

/** A floating name tag over a real player. */
export function nameTag(name: string): THREE.Sprite {
  const tex = canvasTexture(256, 64, (g, w, h) => {
    g.font = `900 34px ${FONT}`;
    const width = Math.min(w - 8, g.measureText(name).width + 32);
    g.beginPath();
    g.roundRect((w - width) / 2, 6, width, h - 12, 26);
    g.fillStyle = 'rgba(26, 16, 38, 0.8)';
    g.fill();
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = PALETTE.cream;
    g.fillText(name, w / 2, h / 2 + 2);
  });
  const sprite = new THREE.Sprite(
    noOutline(new THREE.SpriteMaterial({ map: tex, depthWrite: false })),
  );
  sprite.scale.set(2, 0.5, 1);
  sprite.position.y = 3.3;
  return sprite;
}

export class RemotePlayers {
  private readonly players = new Map<string, Remote>();

  /** Everyone else, in one group (so they can all be hidden at once). */
  private readonly layer = new THREE.Group();

  constructor(
    scene: THREE.Object3D,
    private readonly area: AreaLayout,
  ) {
    this.layer.name = 'remote-players';
    scene.add(this.layer);
  }

  /** Hide everyone else (you're in a shop's fitting room, on your own). */
  setAllHidden(hidden: boolean): void {
    this.layer.visible = !hidden;
  }

  /** An NPC patron (run by the server), not a real player. */
  isNpc(id: string): boolean {
    return this.players.get(id)?.npc ?? false;
  }

  /** Other real players (not NPC patrons). */
  get humanCount(): number {
    let n = 0;
    for (const r of this.players.values()) if (!r.npc) n++;
    return n;
  }

  /** The avatar object for a player, e.g. to attach a chat bubble. */
  rig(id: string): CharacterRig | undefined {
    return this.players.get(id)?.rig;
  }

  /** Everyone's avatar. */
  rigs(): THREE.Object3D[] {
    return [...this.players.values()].filter((r) => !r.seat).map((r) => r.rig.root);
  }

  /** Hide name tags for these players (e.g. those at your table, already listed on screen). */
  hideTagsFor(ids: ReadonlySet<string>): void {
    for (const [id, r] of this.players) {
      const tag = r.rig.root.getObjectByName('nametag');
      if (tag) tag.visible = !ids.has(id);
    }
  }

  /** Where everyone is standing (as of the last update). */
  positions(): Array<{ x: number; z: number }> {
    return [...this.players.values()].map((r) => r.rig.root.position);
  }

  /** Where the other real players are (not the NPC patrons): for the map. */
  humanPositions(): Array<{ x: number; z: number }> {
    return [...this.players.values()].filter((r) => !r.npc).map((r) => r.rig.root.position);
  }

  /** The nearest critter (player or patron) standing within `reach` on this floor (not sitting down). */
  nearestStanding(
    x: number,
    z: number,
    level: number,
    reach: number,
  ): { id: string; name: string } | null {
    let best: { id: string; name: string } | null = null;
    let bestD = reach;
    for (const [id, r] of this.players) {
      if (r.seat || r.level !== level) continue;
      const p = r.rig.root.position;
      const d = Math.hypot(p.x - x, p.z - z);
      if (d <= bestD) [best, bestD] = [{ id, name: r.name }, d];
    }
    return best;
  }

  /** Every other player on their feet on the ground floor. */
  standing(): Array<{ id: string; x: number; y: number; z: number }> {
    return [...this.players]
      .filter(([, r]) => !r.seat && !r.npc && r.level === 0 && r.rig.root.visible)
      .map(([id, { rig }]) => {
        const { x, y, z } = rig.root.position;
        return { id, x, y, z };
      });
  }

  /** Their name, if they're here. */
  nameOf(id: string): string | undefined {
    return this.players.get(id)?.name;
  }

  ids(): string[] {
    return [...this.players.keys()];
  }

  add(p: PlayerSnapshot, now: number): void {
    this.remove(p.id);
    const job = p.job ?? null;
    const rig = buildCharacter(wornLook(p.avatar, job));
    // Real players get a name tag; NPC patrons are just part of the crowd.
    if (!p.npc) {
      const tag = nameTag(p.name);
      tag.name = 'nametag';
      rig.root.add(tag);
    }
    const buffer = new SnapshotBuffer();
    buffer.reset({ t: now, x: p.x, z: p.z, rotY: p.rotY });
    this.players.set(p.id, {
      rig,
      buffer,
      seat: null,
      npc: p.npc,
      name: p.name,
      level: p.level,
      jumpedAt: -1e9,
      feet: 0,
      avatar: p.avatar,
      job,
    });
    this.layer.add(rig.root);
  }

  /** Hide someone (they're driving: their car stands in for them). */
  setHidden(id: string, hidden: boolean): void {
    const r = this.players.get(id);
    if (r) r.rig.root.visible = !hidden;
  }

  /** Someone changed their look (at the salon or clothing store): swap their critter in place. */
  restyle(id: string, avatar: Avatar): void {
    const r = this.players.get(id);
    if (!r) return;
    r.avatar = avatar;
    this.rebuild(r);
  }

  /** Someone clocked on or off a job: into the uniform, or back in their own clothes. */
  dress(id: string, job: JobId | null): void {
    const r = this.players.get(id);
    if (!r || r.job === job) return;
    r.job = job;
    this.rebuild(r);
  }

  /** Swap their critter for one in their current look, in place. */
  private rebuild(r: Remote): void {
    const rig = buildCharacter(wornLook(r.avatar, r.job));
    // Changed look in a chair: the new critter sits there too.
    if (r.seat) rig.setSitting(true, r.seat.lift);
    rig.root.position.copy(r.rig.root.position);
    rig.root.rotation.copy(r.rig.root.rotation);
    rig.root.visible = r.rig.root.visible;
    const tag = r.rig.root.getObjectByName('nametag');
    if (tag) rig.root.add(tag);
    this.layer.remove(r.rig.root);
    this.layer.add(rig.root);
    r.rig = rig;
  }

  remove(id: string): void {
    const r = this.players.get(id);
    if (!r) return;
    this.layer.remove(r.rig.root);
    this.players.delete(id);
  }

  clear(): void {
    for (const id of [...this.players.keys()]) this.remove(id);
  }

  push(id: string, t: number, x: number, z: number, rotY: number, level = 0): void {
    const r = this.players.get(id);
    if (!r) return;
    r.buffer.push({ t, x, z, rotY });
    r.level = level;
  }

  /** Play a jump (time in seconds, the same clock as update()). */
  jump(id: string, time: number): void {
    const r = this.players.get(id);
    if (r) r.jumpedAt = time;
  }

  /** Which floor a player is on (0 if unknown). */
  levelOf(id: string): number {
    return this.players.get(id)?.level ?? 0;
  }

  /** Seat (or unseat with null) a remote player in a chair. */
  setSeat(id: string, seat: Remote['seat'], now: number): void {
    const r = this.players.get(id);
    if (!r) return;
    if (!seat && r.seat)
      r.buffer.reset({
        t: now,
        x: r.rig.root.position.x,
        z: r.rig.root.position.z,
        rotY: r.rig.root.rotation.y,
      });
    r.seat = seat;
    r.rig.setSitting(seat !== null, seat?.lift);
  }

  /** Whether someone's in a boat or an aircraft: over the sea, but not in it. */
  aboard: (id: string) => boolean = () => false;

  update(now: number, time: number): void {
    for (const [id, r] of this.players) {
      if (r.seat) {
        const y = r.seat.y ?? floorHeight(this.area, r.level);
        r.rig.root.position.set(r.seat.x, y, r.seat.z);
        r.rig.root.rotation.y = r.seat.rotY;
        r.rig.animate(time, 0);
        continue;
      }
      const pose = r.buffer.sample(now);
      if (!pose) continue;
      // Height follows from where they stand; the hop adds on top.
      r.feet = feetAt(this.area, pose.x, pose.z, r.level, r.feet);
      const hop = jumpOffset(time - r.jumpedAt);
      const y = r.feet + hop;
      r.rig.setAir(hop);
      const wet = r.level === 0 && Boolean(this.area.outdoors) && swimming(pose.x, pose.z);
      r.rig.setSwim(wet && !this.aboard(id));
      r.rig.root.position.set(pose.x, y, pose.z);
      r.rig.root.rotation.y = pose.rotY;
      r.rig.animate(time, pose.speed);
    }
  }
}
