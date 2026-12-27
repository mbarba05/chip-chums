/**
 * Guns, on your screen: getting them out (Q), aiming over the shoulder (hold the right mouse
 * button), firing (left), reloading (R); and everyone else's guns and shots. The server says
 * who's hurt (see its combat.ts).
 */
import {
  GUNS,
  GUN_HEIGHT,
  GUN_IDS,
  type AreaLayout,
  type ClientMessage,
  type GunId,
  type ServerMessage,
} from '@chip-chums/shared';
import * as THREE from 'three';
import { sound } from '../audio/sound';
import type { CharacterRig } from '../characters/character';
import type { Input } from '../engine/input';
import { h } from '../ui/dom';
import { buildPistol, buildShotgun, buildSmg } from '../world/guns';
import { ShotShow } from '../world/shotShow';
import { aimAt, type Body } from './aimRay';

/** The gun stays up this long after a shot (s). */
const LOWERED_AFTER = 1.4;
/** Where the muzzle is, from the feet: up, and ahead. */
const MUZZLE: Record<GunId, number> = { pistol: 0.85, smg: 1.15, shotgun: 1.7 };

/** How far out to the side it's held (m). */
const GUN_SIDE = 0.5;

export function gunModel(gun: GunId): THREE.Group {
  const g = gun === 'pistol' ? buildPistol().group : gun === 'smg' ? buildSmg() : buildShotgun();
  g.traverse((o) => (o.renderOrder = 0));
  g.scale.setScalar(2.6);
  g.userData.gun = true; // (held out to the side: see the character's overlay)
  return g;
}

export interface GunHost {
  me(): string | null;
  rigOf(id: string): CharacterRig | undefined;
  area: AreaLayout;
  camera: THREE.PerspectiveCamera;
  /** Everyone on their feet who could be hit. */
  bodies(): Body[];
  cars(): Array<Array<{ x: number; z: number; r: number }>>;
  tellPosition(): void;
  send(message: ClientMessage): void;
  toast(text: string): void;
}

export class Gunplay {
  owned: GunId[] = [];
  /** What we've got out. */
  gun: GunId | null = null;
  private readonly show: ShotShow;
  /** Everyone who's got a gun out, which, whose rig it's been put in, and till when it's up. */
  private readonly out = new Map<string, { gun: GunId; rig?: CharacterRig; upUntil: number }>();
  private readonly ammo: Record<GunId, number> = {
    pistol: GUNS.pistol.mag,
    smg: GUNS.smg.mag,
    shotgun: GUNS.shotgun.mag,
  };
  private reloadUntil = 0;
  private nextShot = 0;
  private trigger = false;
  private pulled = false;
  private aimHeld = false;
  private hitUntil = 0;
  private kick = 0;
  private time = 0;
  private readonly hud = h('div', { className: 'gun-hud', hidden: true });
  private readonly cross = h('div', { className: 'gun-cross', hidden: true });
  private readonly ouch = h('div', { className: 'gun-ouch' });

  constructor(
    scene: THREE.Object3D,
    private readonly canvas: HTMLElement,
    ui: HTMLElement,
    private readonly host: GunHost,
  ) {
    this.show = new ShotShow(scene);
    ui.append(this.hud, this.cross, this.ouch);
    // (Mouse events, not pointer events: a second button gives no new pointerdown.)
    canvas.addEventListener('mousedown', (e) => {
      if (!this.gun) return;
      this.grabMouse();
      if (e.button === 0) this.trigger = this.pulled = true;
      if (e.button === 2) this.aimHeld = true;
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.trigger = false;
      if (e.button === 2) this.aimHeld = false;
    });
    document.addEventListener('pointerlockchange', () => {
      if (document.pointerLockElement !== canvas) this.trigger = this.aimHeld = false;
    });
  }

  /** So the mouse looks round without being held down. (Esc lets go; the next click's enough.) */
  private grabMouse(): void {
    if (document.pointerLockElement === this.canvas) return;
    void (this.canvas.requestPointerLock?.() as Promise<void> | undefined)?.catch?.(() => {});
  }

  get aiming(): boolean {
    return !!this.gun && this.aimHeld;
  }

  /** Gun up: aiming, or only just fired. The critter faces where you're looking. */
  get up(): boolean {
    const mine = this.out.get(this.host.me() ?? '');
    return !!this.gun && (this.aimHeld || this.trigger || this.time < (mine?.upUntil ?? 0));
  }

  /** Q: the next gun you own, then none. */
  next(): void {
    if (!this.owned.length) {
      this.host.toast('You don’t own a gun. They sell them at Chip Range 🎯');
      return;
    }
    const mine = GUN_IDS.filter((g) => this.owned.includes(g));
    const i = this.gun ? mine.indexOf(this.gun) + 1 : 0;
    if (i >= mine.length) this.putAway();
    else this.host.send({ type: 'drawGun', gun: mine[i]! });
  }

  putAway(): void {
    if (!this.gun) return;
    this.host.send({ type: 'drawGun', gun: null });
    const me = this.host.me();
    if (me) this.onDrawn(me, null);
  }

  /** Let go of the mouse (a menu's opened). */
  letGo(): void {
    this.trigger = this.aimHeld = false;
    if (this.gun && document.pointerLockElement === this.canvas) document.exitPointerLock();
  }

  onDrawn(id: string, gun: GunId | null): void {
    const was = this.out.get(id);
    if (was?.rig) {
      was.rig.hold(null);
      was.rig.setStance(0, false);
    }
    if (gun) this.out.set(id, { gun, upUntil: 0 });
    else this.out.delete(id);
    if (id !== this.host.me()) return;
    if (!gun) this.letGo();
    this.gun = gun;
    this.reloadUntil = 0;
    if (gun) {
      this.grabMouse();
      sound.play('click');
    }
  }

  /** Everyone's gone (you've left), or somebody has. */
  forget(id?: string): void {
    if (id) this.out.delete(id);
    else {
      this.letGo();
      this.out.clear();
      this.gun = null;
    }
  }

  /** Somebody's shots: ours are drawn already, so only whether they hit. */
  onShots(m: Extract<ServerMessage, { type: 'shots' }>): void {
    const me = this.host.me();
    if (me && m.hit.includes(me)) {
      this.ouch.classList.remove('on');
      void this.ouch.offsetWidth; // (so it starts again)
      this.ouch.classList.add('on');
    }
    if (m.by === me) {
      if (m.hit.length) this.hitUntil = performance.now() + 160;
      return;
    }
    const rig = this.host.rigOf(m.by);
    if (!rig) return;
    const held = this.out.get(m.by);
    if (held) held.upUntil = this.time + LOWERED_AFTER;
    // An officer's shots go to where whoever they're after is on this screen, not a moment ago.
    const { aimedAt } = m;
    const now = aimedAt && this.host.rigOf(aimedAt.id)?.root.position;
    const [dx, dz] = now ? [now.x - aimedAt.x, now.z - aimedAt.z] : [0, 0];
    const ends = m.ends.map(([x, y, z]) => new THREE.Vector3(x + dx, y, z + dz));
    const soft = new Set(m.hit.length ? ends.keys() : []);
    this.show.fire(this.muzzle(rig, m.gun), ends, soft);
    const { x, z } = rig.root.position;
    sound.play('shot', { at: { x, z, level: 0 } });
  }

  private muzzle(rig: CharacterRig, gun: GunId): THREE.Vector3 {
    const { position: p, rotation } = rig.root;
    const far = MUZZLE[gun];
    const [s, c] = [Math.sin(rotation.y), Math.cos(rotation.y)];
    return new THREE.Vector3(
      p.x + s * far + c * GUN_SIDE,
      p.y + GUN_HEIGHT + 0.12,
      p.z + c * far - s * GUN_SIDE,
    );
  }

  /** Each frame we could have a gun out. `yaw`: the way we're looking. */
  controls(input: Input, yaw: number, dt: number): void {
    if (input.wasPressed('KeyQ')) this.next();
    this.kick = Math.max(0, this.kick - dt * 6);
    const { gun } = this;
    if (!gun) return;
    if (input.wasPressed('KeyR')) this.reload(gun);
    const now = performance.now();
    if (this.reloadUntil && now >= this.reloadUntil) {
      this.reloadUntil = 0;
      this.ammo[gun] = GUNS[gun].mag;
      sound.play('click');
    }
    const pull = this.pulled || (GUNS[gun].auto && this.trigger);
    if (!pull || now < this.nextShot) return;
    this.pulled = false;
    if (this.reloadUntil) return;
    this.fire(gun, yaw, now);
  }

  private reload(gun: GunId): void {
    if (this.reloadUntil || this.ammo[gun] >= GUNS[gun].mag) return;
    this.reloadUntil = performance.now() + GUNS[gun].reloadMs;
    sound.play('click');
  }

  private fire(gun: GunId, yaw: number, now: number): void {
    const { gapMs, pellets, spread, range } = GUNS[gun];
    const me = this.host.me();
    const rig = me ? this.host.rigOf(me) : undefined;
    if (!me || !rig) return;
    this.nextShot = now + gapMs;
    this.ammo[gun]--;
    const held = this.out.get(me);
    if (held) held.upUntil = this.time + LOWERED_AFTER;
    rig.root.rotation.y = yaw;
    const { camera } = this.host;
    const ahead = camera.getWorldDirection(new THREE.Vector3());
    const right = new THREE.Vector3().crossVectors(ahead, camera.up).normalize();
    const up = new THREE.Vector3().crossVectors(right, ahead);
    const wide = this.aimHeld ? spread.aimed : spread.hip;
    const [bodies, cars] = [this.host.bodies(), this.host.cars()];
    const ends: THREE.Vector3[] = [];
    const hits = new Map<string, number>();
    const soft = new Set<number>();
    const { x, z } = rig.root.position;
    for (let i = 0; i < pellets; i++) {
      // (Anywhere in a circle, more often near the middle.)
      const [r, a] = [Math.random() * wide, Math.random() * Math.PI * 2];
      const dir = ahead
        .clone()
        .addScaledVector(right, Math.cos(a) * r)
        .addScaledVector(up, Math.sin(a) * r)
        .normalize();
      const shot = aimAt(this.host.area, { x, z }, camera.position, dir, range, bodies, cars);
      ends.push(shot.end);
      if (!shot.id) continue;
      soft.add(i);
      hits.set(shot.id, (hits.get(shot.id) ?? 0) + 1);
    }
    this.show.fire(this.muzzle(rig, gun), ends, soft);
    sound.play('shot');
    this.kick = 1;
    const round = (n: number) => Math.round(n * 100) / 100;
    this.host.tellPosition();
    this.host.send({
      type: 'shoot',
      yaw,
      ends: ends.map((e): [number, number, number] => [round(e.x), round(e.y), round(e.z)]),
      hits: [...hits].map(([id, n]) => ({ id, n })),
    });
    if (this.ammo[gun] <= 0) this.reload(gun);
  }

  /** Every frame: guns in paws, streaks in the air, and the crosshair. */
  update(time: number, dt: number): void {
    this.time = time;
    this.show.update(dt);
    const me = this.host.me();
    for (const [id, o] of this.out) {
      const rig = this.host.rigOf(id);
      if (!rig) continue;
      if (rig !== o.rig) {
        rig.hold(gunModel(o.gun));
        o.rig = rig;
      }
      rig.setStance(0, id === me ? this.up : time < o.upUntil);
    }
    const { gun } = this;
    this.hud.hidden = this.cross.hidden = !gun;
    if (!gun) return;
    const reloading = this.reloadUntil > 0;
    const text = `${GUNS[gun].name}  ${reloading ? 'reloading…' : `${this.ammo[gun]} / ${GUNS[gun].mag}`}`;
    if (this.hud.textContent !== text) this.hud.textContent = text;
    const open = (this.aimHeld ? 6 : 13) + this.kick * 8;
    this.cross.style.setProperty('--open', `${open.toFixed(1)}px`);
    this.cross.classList.toggle('hit', performance.now() < this.hitUntil);
  }
}
