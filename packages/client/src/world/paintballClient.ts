/**
 * Paintball at Splat Park, on screen (see the shared paintball.ts). The server runs the match
 * and settles every shot; this draws it: the computer players (bots) running about, paint
 * balls flying and bursting, splats on the bunkers and the ground, the crosshair, the match
 * clock and scores, and the scoreboard at the end.
 *
 * You play it in first person, with shooter controls (Call of Duty style). Click to grab the
 * mouse (Esc lets go), then:
 * - mouse: look round; hold left button to fire (as fast as the blaster goes);
 * - hold right button: aim down the sights (zoom in, dead-on shots, slower steps);
 *   firing from the hip sprays a little;
 * - WASD move, Shift sprint (no firing on the run), Space jump;
 * - C: crouch, or stand back up (slower, steadier, and a smaller target behind a bunker);
 * - R: reload (it reloads by itself when the hopper's empty).
 */
import * as THREE from 'three';
import {
  PAINT_DESK,
  PAINT_FEE,
  PAINT_FIRE_MS,
  PAINT_MATCH_MS,
  PAINT_OUT_MS,
  PAINT_RANGE,
  PAINT_SPEED,
  lookFor,
  type PaintMatchView,
  PAINTBALL_LOT,
  PAINT_BUNKERS,
  PAINT_COLORS,
  PAINT_DECK,
  PAINT_EYE,
  PAINT_EYE_CROUCHED,
  PAINT_FIELD,
} from '@chip-chums/shared';
import { sound } from '../audio/sound';
import { showBubble } from '../characters/bubble';
import { buildCharacter, type CharacterRig } from '../characters/character';
import { h } from '../ui/dom';
import { noOutline } from '../style/toon';
import type { InteractionPoint } from './interactions';
import { bunkerTargets } from './bunkers';
import { PaintDrops, firstHit, groundSplat, pieceOf, splatMaterial, splatOn } from './paintSplat';
import { SIGHT_HEIGHT, buildMarker, paintMarker } from './guns';
import type { CameraShot } from '../engine/orbitCamera';

/** Balls in the hopper, and how long a reload takes. */
const MAG = 20;
const RELOAD_MS = 1500;
/** How far off a ball can go fired from the hip (radians either way); aimed, it goes true. */
const HIP_SPREAD = 0.022;
/** The field of view (degrees): first person, aiming down the sights, and the usual camera. */
const FOV_HIP = 72;
const FOV_ADS = 46;
const FOV_NORMAL = 50;
const UP = new THREE.Vector3(0, 1, 0);

/** The most splats left lying about (the oldest go first). */
const MAX_SPLATS = 80;

interface Ball {
  mesh: THREE.Mesh;
  from: THREE.Vector3;
  to: THREE.Vector3;
  t: number;
  seconds: number;
  hit: string | null;
  /** Burst on someone just back in, who can't be tagged yet. */
  safe: string | null;
  color: string;
  ground: boolean;
  /** Ran out of range in the air: it falls to the ground on the way. */
  drops: boolean;
  /** The bunker it lands on, and which way the surface there faces. */
  on: { mesh: THREE.Mesh; normal: THREE.Vector3 } | null;
}

interface Bot {
  rig: CharacterRig;
  at: THREE.Vector2;
  want: THREE.Vector2;
  rotY: number;
  speed: number;
  out: boolean;
}

export interface PaintHost {
  me(): string | null;
  /** Another player's (or our own) rig. */
  rigOf(id: string): CharacterRig | undefined;
  /** Put us here on the field. */
  teleport(x: number, z: number): void;
  toast(text: string): void;
  /** The server's clock (ms). */
  now(): number;
  /** Which way we're looking (rotY: 0 is +z) and up/down (radians, up is positive). */
  look(): { yaw: number; pitch: number };
  /** Tell the server where we stand right now (before a shot, so it's fired from there). */
  tellPosition(): void;
  /** Where we stand. */
  feet(): THREE.Vector3;
  send(
    message:
      | { type: 'paintJoin' }
      | { type: 'paintLeave' }
      | {
          type: 'paintShot';
          yaw: number;
          pitch: number;
          seen: Array<{ id: string; x: number; z: number }>;
        }
      | { type: 'paintCrouch'; on: boolean },
  ): void;
}

/** A small seeded random, so each bot looks the same on every screen. */
function seeded(text: string): () => number {
  let a = [...text].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class PaintballClient {
  readonly group = new THREE.Group();
  /** The camera's field of view when nobody's playing (the gun range zooms in with it). */
  restingFov = FOV_NORMAL;
  private match: PaintMatchView | null = null;
  private readonly bots = new Map<string, Bot>();
  private readonly balls: Ball[] = [];
  private readonly splats: THREE.Mesh[] = [];
  private splatted = 0;
  private readonly ballGeo = new THREE.SphereGeometry(0.09, 8, 6);
  private readonly materials = new Map<string, THREE.Material>();
  private readonly drops = new PaintDrops();
  private readonly targets = bunkerTargets(PAINT_BUNKERS);
  private readonly gun = buildMarker();
  /** We're out (tagged) until then (performance.now ms). */
  private outUntil = 0;
  private lastFire = 0;
  /** The blaster in your view (first person), and its kick after a shot. */
  private readonly viewGun = buildMarker();
  private kick = 0;
  private crouched = false;
  /** Holding the fire and aim buttons; how far into aiming (0–1, eased). */
  private triggerHeld = false;
  private aimHeld = false;
  private ads = 0;
  private sprinting = false;
  private ammo = MAG;
  private reloadUntil = 0;
  /** When the reload started (for the blaster's dip-and-tilt). */
  private reloadStart = 0;
  /** A hit marker on the crosshair until then. */
  private hitUntil = 0;
  /** Other players' crouches, and whose critters we've put in the paintball stance. */
  private readonly crouches = new Map<string, boolean>();
  private readonly stanced = new Set<string>();
  /** When Esc last let go of the mouse (so that same Esc doesn't also quit the match). */
  private unlockedAt = 0;
  /** How low the eye is (0 standing, 1 crouched), eased. */
  private dip = 0;
  private readonly hud = h('div', { className: 'range-hud', hidden: true });
  private readonly cross = h('div', { className: 'range-cross paint-cross', hidden: true });
  private readonly card = h('div', { className: 'range-card', hidden: true });
  private cardUntil = 0;
  private lastHud = '';

  /** The sign-up desk, for the "press E" prompt. */
  readonly desk: InteractionPoint = {
    id: 'paint-desk',
    x: PAINT_DESK.x,
    z: PAINT_DESK.z,
    radius: 2.6,
    label: 'play paintball',
    detail: `${PAINT_FEE} cash · ${PAINT_MATCH_MS / 60_000} min match`,
    kind: 'paint',
    level: 0,
  };

  private readonly canvas: HTMLElement;

  constructor(
    private readonly camera: THREE.PerspectiveCamera,
    canvas: HTMLElement,
    ui: HTMLElement,
    private readonly host: PaintHost,
  ) {
    ui.append(this.hud, this.cross, this.card);
    this.gun.scale.setScalar(2.6);
    this.gun.traverse((o) => (o.renderOrder = 0));
    this.viewGun.visible = false;
    this.group.add(this.viewGun, this.drops.mesh);
    // Out of sight, so the graphics card has paint ready before the first splat.
    const ready = new THREE.Mesh(groundSplat(1), splatMaterial(PAINT_COLORS[0]));
    ready.visible = false;
    this.group.add(ready);
    // Click to grab the mouse for looking round; once it's grabbed, left fires and right aims.
    // (Mouse events, not pointer events: pressing a second button while one's held down gives
    // no new pointerdown, so firing while aiming down the sights would do nothing.)
    canvas.addEventListener('mousedown', (e) => {
      if (!this.playing) return;
      if (document.pointerLockElement !== canvas) {
        if (e.button === 0) void canvas.requestPointerLock?.();
        return;
      }
      if (e.button === 0) {
        this.triggerHeld = true;
        this.fire();
      }
      if (e.button === 2) this.aimHeld = true;
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.triggerHeld = false;
      if (e.button === 2) this.aimHeld = false;
    });
    canvas.addEventListener('contextmenu', (e) => {
      if (this.playing) e.preventDefault();
    });
    this.canvas = canvas;
    document.addEventListener('pointerlockchange', () => {
      if (document.pointerLockElement !== canvas) {
        this.unlockedAt = performance.now();
        this.triggerHeld = this.aimHeld = false;
      }
    });
  }

  /** Signed up and in the match now. */
  get playing(): boolean {
    const me = this.host.me();
    return !!me && !!this.match?.fighters.some((f) => f.id === me);
  }

  /** Tagged and waiting to go back in: can't move. */
  get out(): boolean {
    return this.playing && performance.now() < this.outUntil;
  }

  onMatch(match: PaintMatchView | null): void {
    const was = this.playing;
    this.match = match;
    const now = this.playing;
    if (now && !was) {
      this.host.rigOf(this.host.me()!)?.hold(this.gun);
      const color = this.colorOf(this.host.me()!);
      for (const gun of [this.gun, this.viewGun]) paintMarker(gun, color);
      this.ammo = MAG;
      this.reloadUntil = 0;
      sound.play('countdown');
    }
    // Other players in the match hold their blasters up (and crouch); out of it, they don't.
    const me = this.host.me();
    const fighting = new Set(match?.fighters.filter((f) => !f.bot && f.id !== me).map((f) => f.id));
    for (const id of fighting) {
      this.host.rigOf(id)?.setStance(this.crouches.get(id) ? 1 : 0, true);
      this.stanced.add(id);
    }
    for (const id of this.stanced)
      if (!fighting.has(id)) {
        this.host.rigOf(id)?.setStance(0, false);
        this.stanced.delete(id);
        this.crouches.delete(id);
      }
    if (!now && was) this.stopPlaying();
    // Bots no longer in the match go.
    const ids = new Set(match?.fighters.filter((f) => f.bot).map((f) => f.id));
    for (const [id, bot] of this.bots)
      if (!ids.has(id)) {
        this.group.remove(bot.rig.root);
        this.bots.delete(id);
      }
  }

  private stopPlaying(): void {
    this.outUntil = 0;
    this.triggerHeld = this.aimHeld = false;
    this.host.rigOf(this.host.me() ?? '')?.setStance(0, false);
    this.viewGun.visible = false;
    this.crouch(false);
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    const rig = this.host.rigOf(this.host.me() ?? '');
    rig?.hold(null);
    this.hud.hidden = true;
    this.cross.hidden = true;
  }

  /**
   * Every frame we're playing: C crouches (or stands), R reloads, a held trigger keeps firing,
   * and sprinting stands you up and lowers the blaster.
   */
  controls(input: { wasPressed(code: string): boolean }, sprinting: boolean): void {
    this.sprinting = sprinting;
    if (this.out) return;
    if (input.wasPressed('KeyC')) this.crouch(!this.crouched);
    if (sprinting && this.crouched) this.crouch(false);
    if (input.wasPressed('KeyR')) this.reload();
    if (this.triggerHeld && !sprinting) this.fire();
  }

  /** Aiming down the sights now (for slower steps). */
  get aiming(): boolean {
    return this.playing && this.aimHeld && !this.sprinting && !this.out;
  }

  private reload(): void {
    const now = performance.now();
    if (this.ammo >= MAG || now < this.reloadUntil) return;
    this.reloadUntil = now + RELOAD_MS;
    this.reloadStart = now;
    sound.play('click');
  }

  /** C: crouch or stand: tell the server (crouched, you're a smaller target). */
  crouch(on: boolean): void {
    if (on === this.crouched || (on && !this.playing)) return;
    this.crouched = on;
    this.host.send({ type: 'paintCrouch', on });
  }

  get crouching(): boolean {
    return this.crouched;
  }

  /** Someone else crouched or stood up. */
  onCrouch(id: string, on: boolean): void {
    if (id === this.host.me()) return;
    this.crouches.set(id, on);
    this.host.rigOf(id)?.setStance(on ? 1 : 0, true);
  }

  /** The first-person view: our eyes, looking where the mouse points. */
  view(): CameraShot | null {
    if (!this.playing) return null;
    const { yaw, pitch } = this.host.look();
    const eye = this.host
      .feet()
      .clone()
      .add(new THREE.Vector3(0, PAINT_EYE - (PAINT_EYE - PAINT_EYE_CROUCHED) * this.dip, 0));
    const dir = new THREE.Vector3(
      Math.sin(yaw) * Math.cos(pitch),
      Math.sin(pitch) + this.kick * 0.03,
      Math.cos(yaw) * Math.cos(pitch),
    );
    return { position: eye, lookAt: eye.clone().add(dir) };
  }

  /** The blaster low on the right of the view, pointing through the crosshair. */
  private placeViewGun(): void {
    const cam = this.camera;
    const forward = cam.getWorldDirection(new THREE.Vector3());
    const right = new THREE.Vector3().crossVectors(forward, cam.up).normalize();
    const down = new THREE.Vector3().crossVectors(right, forward).normalize().negate();
    const at = cam.position
      .clone()
      // From the hip (low on the right) up to the eye to aim down the sights; lowered running.
      .addScaledVector(forward, 0.6 - this.kick * 0.05 - this.ads * 0.12)
      .addScaledVector(right, 0.24 * (1 - this.ads))
      .addScaledVector(down, 0.24 + (SIGHT_HEIGHT - 0.24) * this.ads + (this.sprinting ? 0.12 : 0));
    // Reloading: the blaster dips and tips over, a new hopper goes on, and it comes back up.
    const r = this.reloadUntil
      ? Math.sin(Math.min(1, (performance.now() - this.reloadStart) / RELOAD_MS) * Math.PI)
      : 0;
    at.addScaledVector(down, 0.14 * r).addScaledVector(right, -0.05 * r);
    this.viewGun.position.copy(at);
    this.viewGun.lookAt(at.clone().addScaledVector(forward, 10));
    this.viewGun.rotateX(-this.kick * 0.1 * (1 - this.ads) + 0.35 * r);
    this.viewGun.rotateZ(0.9 * r);
  }

  onBots(
    list: Array<{ id: string; x: number; z: number; rotY: number; crouched?: boolean }>,
  ): void {
    for (const b of list) {
      let bot = this.bots.get(b.id);
      if (!bot) {
        const rig = buildCharacter(lookFor(seeded(b.id)));
        rig.hold(this.botGun(this.colorOf(b.id)));
        this.group.add(rig.root);
        bot = {
          rig,
          at: new THREE.Vector2(b.x, b.z),
          want: new THREE.Vector2(b.x, b.z),
          rotY: b.rotY,
          speed: 0,
          out: false,
        };
        this.bots.set(b.id, bot);
      }
      bot.want.set(b.x, b.z);
      bot.rotY = b.rotY;
      bot.rig.setStance(b.crouched ? 1 : 0, true);
    }
    if (!list.length) {
      for (const bot of this.bots.values()) this.group.remove(bot.rig.root);
      this.bots.clear();
    }
  }

  private botGun(color: string): THREE.Group {
    const g = buildMarker(color);
    g.scale.setScalar(2.6);
    g.traverse((o) => (o.renderOrder = 0));
    return g;
  }

  private colorOf(id: string): string {
    return this.match?.fighters.find((f) => f.id === id)?.color ?? '#ff3d5a';
  }

  private material(color: string): THREE.Material {
    let m = this.materials.get(color);
    if (!m) {
      m = noOutline(new THREE.MeshStandardMaterial({ color, roughness: 0.2 }));
      this.materials.set(color, m);
    }
    return m;
  }

  /** Where a fighter's critter is drawn (a bot's, a player's, or ours). */
  private rigFor(id: string): CharacterRig | undefined {
    return this.bots.get(id)?.rig ?? this.host.rigOf(id);
  }

  /** A ball flies (anyone's, ours included: the server says where it went). */
  onSplat(m: {
    by: string;
    from: { x: number; z: number };
    to: { x: number; z: number };
    fromY: number;
    toY: number;
    hit: string | null;
    safe?: string | null;
  }): void {
    const color = this.colorOf(m.by);
    // From just under the shooter's eyes (out of the muzzle), to where it stopped.
    const from = new THREE.Vector3(m.from.x, m.fromY - 0.2, m.from.z);
    let to = new THREE.Vector3(m.to.x, m.toY, m.to.z);
    const drops = !m.hit && !m.safe && m.toY >= 0.1 && from.distanceTo(to) >= PAINT_RANGE - 0.25;
    let on: Ball['on'] = null;
    let ground = drops;
    if (!m.hit && !m.safe && !drops) ({ to, on, ground } = this.landing(m, to));
    const length = from.distanceTo(to);
    const mesh = new THREE.Mesh(this.ballGeo, this.material(color));
    mesh.position.copy(from);
    // Stretched along the way it's going, as something that fast looks.
    mesh.lookAt(to);
    mesh.scale.set(0.8, 0.8, 3.5);
    this.group.add(mesh);
    this.balls.push({
      mesh,
      from,
      to,
      t: 0,
      seconds: Math.max(0.05, length / PAINT_SPEED),
      hit: m.hit,
      safe: m.safe ?? null,
      color,
      ground,
      drops,
      on,
    });
    const at = { x: m.from.x, z: m.from.z, level: 0 };
    if (m.by !== this.host.me()) sound.play('pop', { at });
    // Face the way they fired.
    const bot = this.bots.get(m.by);
    if (bot) bot.rotY = Math.atan2(m.to.x - m.from.x, m.to.z - m.from.z);
    // We tagged someone: a hit marker on the crosshair.
    if (m.hit && m.by === this.host.me()) {
      this.hitUntil = performance.now() + 280;
      sound.play('chips');
    }
    if (m.hit && m.hit === this.host.me()) {
      this.outUntil = performance.now() + PAINT_OUT_MS;
      const by = this.match?.fighters.find((f) => f.id === m.by)?.name ?? 'Someone';
      this.host.toast(`🎨 Splat! ${by} got you. Back in ${PAINT_OUT_MS / 1000}s…`);
    }
  }

  /**
   * Where a ball that hit nobody lands, on what's drawn: the server stops it by simpler shapes
   * than you see (and at the field's edge, short of the fence).
   */
  private landing(
    m: { from: { x: number; z: number }; fromY: number },
    stop: THREE.Vector3,
  ): { to: THREE.Vector3; on: Ball['on']; ground: boolean } {
    const eye = new THREE.Vector3(m.from.x, m.fromY, m.from.z);
    const dir = stop.clone().sub(eye).normalize();
    if (!dir.lengthSq()) return { to: stop, on: null, ground: false };
    // As far as the fence, or the ground if that's nearer.
    const lot = PAINTBALL_LOT;
    const net = (PAINT_FIELD.maxZ + PAINT_DECK.minZ) / 2;
    const edge = Math.min(
      dir.x ? ((dir.x > 0 ? lot.maxX : lot.minX) - eye.x) / dir.x : Infinity,
      dir.z ? ((dir.z > 0 ? net : lot.minZ) - eye.z) / dir.z : Infinity,
      PAINT_RANGE,
    );
    const down = dir.y < 0 ? -eye.y / dir.y : Infinity;
    const far = Math.max(0, Math.min(edge, down));
    const hit = firstHit(this.targets, eye, dir, far);
    if (hit) return { to: hit.point, on: { mesh: hit.mesh, normal: hit.normal }, ground: false };
    return { to: eye.addScaledVector(dir, far), on: null, ground: down <= edge };
  }

  /** Back in after a tag (or put on the field on joining). */
  onRespawn(m: { id: string; x: number; z: number }): void {
    if (m.id === this.host.me()) {
      this.outUntil = 0;
      // Back in with a full hopper.
      this.ammo = MAG;
      this.reloadUntil = 0;
      this.reloadStart = 0;
      this.host.teleport(m.x, m.z);
      return;
    }
    const bot = this.bots.get(m.id);
    if (bot) {
      bot.at.set(m.x, m.z);
      bot.want.set(m.x, m.z);
      bot.out = false;
      bot.rig.root.visible = true;
    }
  }

  onResult(m: {
    tags: number;
    outs: number;
    rank: number;
    prize: number;
    board: Array<{ name: string; score: number; bot: boolean }>;
  }): void {
    this.stopPlaying();
    const place = ['🥇 1st', '🥈 2nd', '🥉 3rd'][m.rank - 1] ?? `${m.rank}th`;
    this.card.replaceChildren(
      h('strong', {}, '🎨 Match over!'),
      h('div', { className: 'range-score' }, place),
      h(
        'div',
        {},
        `${m.tags} tag${m.tags === 1 ? '' : 's'} · tagged ${m.outs} time${m.outs === 1 ? '' : 's'}`,
      ),
      h(
        'ol',
        { className: 'paint-board' },
        ...m.board.map((b) => h('li', {}, `${b.name}${b.bot ? ' 🤖' : ''} · ${b.score}`)),
      ),
      h(
        'div',
        { className: 'range-prize' },
        m.prize > 0 ? `+${m.prize} cash` : 'No prize this time',
      ),
      h('div', { className: 'range-again' }, 'Another match? Sign up at the desk'),
    );
    this.card.hidden = false;
    this.cardUntil = performance.now() + 9000;
    sound.play(m.prize > 0 ? 'chips' : 'click');
  }

  /** Fire the way we're looking (through the crosshair). */
  private fire(): void {
    const now = performance.now();
    if (this.out || this.sprinting || now - this.lastFire < PAINT_FIRE_MS) return;
    if (now < this.reloadUntil) return;
    if (this.ammo <= 0) return this.reload();
    this.lastFire = now;
    this.ammo--;
    if (this.ammo === 0) this.reload();
    // From the hip it sprays a little (less crouched); aimed, it goes where you point.
    const spread = HIP_SPREAD * (1 - this.ads) * (this.crouched ? 0.6 : 1);
    const look = this.host.look();
    const yaw = look.yaw + (Math.random() * 2 - 1) * spread;
    const pitch = look.pitch + (Math.random() * 2 - 1) * spread * 0.6;
    const me = this.host.rigOf(this.host.me() ?? '');
    if (me) me.root.rotation.y = yaw;
    this.kick = 1;
    this.host.tellPosition();
    this.host.send({ type: 'paintShot', yaw, pitch, seen: this.seen() });
    sound.play('pop');
  }

  /** Where everyone else is on our screen: a hit counts if it's true to that. */
  private seen(): Array<{ id: string; x: number; z: number }> {
    const me = this.host.me();
    return (this.match?.fighters ?? []).flatMap(({ id }) => {
      const at = id === me ? undefined : this.rigFor(id)?.root.position;
      return at ? [{ id, x: at.x, z: at.z }] : [];
    });
  }

  /** Every frame: balls, splats, bots, the HUD. */
  frame(dt: number, time: number): void {
    this.kick = Math.max(0, this.kick - dt * 9);
    // Aiming down the sights: ease the zoom in and out.
    this.ads += ((this.aiming ? 1 : 0) - this.ads) * Math.min(1, dt * 14);
    const fov = this.playing ? FOV_HIP + (FOV_ADS - FOV_HIP) * this.ads : this.restingFov;
    if (Math.abs(this.camera.fov - fov) > 0.05) {
      this.camera.fov += (fov - this.camera.fov) * Math.min(1, dt * 14);
      this.camera.updateProjectionMatrix();
    }
    if (this.reloadUntil && performance.now() >= this.reloadUntil) {
      this.reloadUntil = 0;
      this.ammo = MAG;
      sound.play('register');
    }
    this.dip += ((this.crouched ? 1 : 0) - this.dip) * Math.min(1, dt * 12);
    this.viewGun.visible = this.playing && !this.out;
    if (this.viewGun.visible) this.placeViewGun();
    this.drops.update(Math.min(dt, 0.05));
    // Balls in flight.
    for (let i = this.balls.length - 1; i >= 0; i--) {
      const b = this.balls[i]!;
      b.t += dt / b.seconds;
      if (b.t < 1) {
        b.mesh.position.lerpVectors(b.from, b.to, b.t);
        if (b.drops) b.mesh.position.y = b.mesh.position.y * (1 - b.t * b.t) + 0.05;
        continue;
      }
      this.group.remove(b.mesh);
      this.balls.splice(i, 1);
      this.burst(b);
    }
    // Bots: glide toward where the server last put them.
    for (const bot of this.bots.values()) {
      const before = bot.at.clone();
      bot.at.lerp(bot.want, Math.min(1, dt * 10));
      const moved = before.distanceTo(bot.at) / Math.max(dt, 1e-3);
      bot.speed += (moved - bot.speed) * Math.min(1, dt * 8);
      bot.rig.root.position.set(bot.at.x, 0, bot.at.y);
      const r = bot.rig.root.rotation;
      r.y += Math.atan2(Math.sin(bot.rotY - r.y), Math.cos(bot.rotY - r.y)) * Math.min(1, dt * 12);
      bot.rig.animate(time, bot.speed);
    }
    if (this.card && !this.card.hidden && performance.now() > this.cardUntil)
      this.card.hidden = true;
    // The HUD.
    const m = this.match;
    if (!m || !this.playing) return;
    const me = this.host.me();
    const left = Math.max(0, Math.ceil((m.endsAt - this.host.now()) / 1000));
    const clock = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    const mine = m.fighters.find((f) => f.id === me);
    const top = [...m.fighters].sort((a, b) => b.score - a.score)[0];
    const outFor = Math.ceil((this.outUntil - performance.now()) / 1000);
    const line =
      `🎨 ${clock}   You ${mine?.score ?? 0}   Top: ${top?.id === me ? 'you!' : `${top?.name} ${top?.score}`}` +
      `   ${this.reloadUntil ? '🔄 Reloading…' : `🟢 ${this.ammo} / ${MAG}`}` +
      (outFor > 0 ? `\nOUT: back in ${outFor}…` : '') +
      (document.pointerLockElement === this.canvas
        ? ''
        : '\nClick to play · Left fire · Right aim · C crouch · R reload · Esc again to quit');
    if (line !== this.lastHud) {
      this.lastHud = line;
      this.hud.textContent = line;
    }
    this.hud.hidden = false;
    this.cross.hidden = this.out;
    // Aiming down the sights: just a dot; a hit: the marker flashes.
    this.cross.classList.toggle('ads', this.ads > 0.5);
    this.cross.classList.toggle('hit', performance.now() < this.hitUntil);
  }

  /** A ball bursts: on someone, a bunker, or the ground. */
  private burst(b: Ball): void {
    const at = { x: b.to.x, z: b.to.z, level: 0 };
    sound.play('splat', { at });
    const back = b.from.clone().sub(b.to).normalize();
    const out = b.on?.normal ?? (b.ground ? UP : back);
    this.drops.burst(b.to.clone().addScaledVector(out, 0.05), out, b.color, b.hit ? 24 : 14);
    if (b.hit) this.paintOn(b, back);
    if (b.hit) {
      const rig = this.rigFor(b.hit);
      if (rig) showBubble(rig.root, { text: '🎨 SPLAT!' });
      const bot = this.bots.get(b.hit);
      if (bot) {
        // Out: they slink off the field till they're back.
        bot.out = true;
        window.setTimeout(() => {
          if (bot.out) bot.rig.root.visible = false;
        }, 600);
      }
      return;
    }
    if (b.safe) {
      const rig = this.rigFor(b.safe);
      if (rig) showBubble(rig.root, { text: '🛡️ Just back in' });
      return;
    }
    // Against the fence it just bursts: there's nothing solid to stick to.
    const size = 0.75 + Math.random() * 0.4;
    let geometry: THREE.BufferGeometry | null = null;
    if (b.ground) geometry = groundSplat(size).translate(b.to.x, 0.012, b.to.z);
    else if (b.on) geometry = splatOn(pieceOf(b.on.mesh), b.to, b.on.normal, size);
    if (!geometry) return;
    const splat = new THREE.Mesh(geometry, splatMaterial(b.color));
    splat.receiveShadow = true;
    splat.renderOrder = ++this.splatted; // newer paint goes over older
    this.group.add(splat);
    this.splats.push(splat);
    if (this.splats.length > MAX_SPLATS) {
      const oldest = this.splats.shift()!;
      this.group.remove(oldest);
      oldest.geometry.dispose();
    }
  }

  /** Paint on whoever was hit, till they're back in. */
  private paintOn(b: Ball, back: THREE.Vector3): void {
    const rig = b.hit ? this.rigFor(b.hit) : undefined;
    if (!rig) return;
    rig.root.updateMatrixWorld(true);
    const body: THREE.Mesh[] = [];
    rig.root.traverse((o) => {
      if (o instanceof THREE.Mesh && o.name !== 'coat' && !this.gunPart(o, rig.root)) body.push(o);
    });
    const from = b.to.clone().addScaledVector(back, 0.5);
    const hit = firstHit(body, from, back.clone().negate(), 2);
    const geometry = hit && splatOn(pieceOf(hit.mesh), hit.point, hit.normal, 0.7);
    if (!hit || !geometry) return;
    // Clear of the fur, and moving with the part it's on.
    const p = geometry.getAttribute('position');
    const n = geometry.getAttribute('normal');
    for (let i = 0; i < p.count; i++)
      p.setXYZ(
        i,
        p.getX(i) + n.getX(i) * 0.03,
        p.getY(i) + n.getY(i) * 0.03,
        p.getZ(i) + n.getZ(i) * 0.03,
      );
    geometry.applyMatrix4(hit.mesh.matrixWorld.clone().invert());
    const splat = new THREE.Mesh(geometry, splatMaterial(b.color));
    hit.mesh.add(splat);
    window.setTimeout(() => {
      splat.removeFromParent();
      geometry.dispose();
    }, PAINT_OUT_MS);
  }

  /** Whether a piece is part of the blaster in someone's paws. */
  private gunPart(o: THREE.Object3D, root: THREE.Object3D): boolean {
    for (let p: THREE.Object3D | null = o; p && p !== root; p = p.parent)
      if (p.userData.marker) return true;
    return false;
  }

  /** Quit the match (Esc). */
  /** Esc: lets go of the mouse first; with it already free, quits the match. */
  escape(): void {
    if (document.pointerLockElement === this.canvas) return document.exitPointerLock();
    if (performance.now() - this.unlockedAt < 400) return;
    this.quit();
  }

  quit(): void {
    if (this.playing) this.host.send({ type: 'paintLeave' });
  }
}
