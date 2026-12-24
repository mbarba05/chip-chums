/**
 * Shooting a round at Chip Range (see the shared range.ts). You stand at your lane looking
 * downrange, with paintball's controls: the mouse looks round, left fires, and holding right
 * aims down the sights (zoomed in, with a steadier hand). Targets flip up
 * and down on the round's schedule (from its seed, the same one the server checks hits
 * against), some sliding side to side. A pistol sits in the corner of the view and
 * kicks with every shot.
 */
import * as THREE from 'three';
import {
  RANGE_AMMO,
  RANGE_DISTANCES,
  RANGE_LANES,
  RANGE_LINE_Z,
  RANGE_ROUND_MS,
  TARGET_FLIP_MS,
  TARGET_RADIUS,
  rangePoints,
  rangeTargets,
  targetAcross,
  targetUp,
  type RangeTarget,
} from '@chip-chums/shared';
import { canvasTexture, noOutline, toon } from '../style/toon';
import { sound } from '../audio/sound';
import { h } from '../ui/dom';
import { SIGHTS, buildPistol } from './guns';
import type { CameraShot } from '../engine/orbitCamera';

/** How high a target's middle stands. */
const TARGET_HEIGHT = 1.45;
/** The field of view (degrees), from the hip and aiming down the sights. */
const FOV_HIP = 50;
const FOV_ADS = 24;
/** How far you turn for each pixel the mouse moves (radians), from the hip. */
const TURN = 0.0021;
/** How far round, down and up you can look (radians). */
const LOOK = { side: 0.5, down: -0.2, up: 0.3 };
/** Your eye, behind the counter. */
const EYE = { y: 2.05, back: 1.9 };

interface Shown {
  target: RangeTarget;
  root: THREE.Group;
  face: THREE.Mesh;
  /** When it was hit (ms into the round), if it was. */
  hitAt: number | null;
}

const bullseye = () =>
  canvasTexture(256, 256, (c, w) => {
    const rings: Array<[number, string]> = [
      [1, '#ffffff'],
      [0.82, '#e8414b'],
      [0.6, '#ffffff'],
      [0.42, '#e8414b'],
      [0.25, '#ffd84d'],
    ];
    for (const [r, color] of rings) {
      c.fillStyle = color;
      c.beginPath();
      c.arc(w / 2, w / 2, (w / 2) * r, 0, Math.PI * 2);
      c.fill();
    }
    c.strokeStyle = '#2a1f3d';
    c.lineWidth = 8;
    c.beginPath();
    c.arc(w / 2, w / 2, w / 2 - 4, 0, Math.PI * 2);
    c.stroke();
  });

export class RangeClient {
  readonly group = new THREE.Group();
  private round: {
    lane: (typeof RANGE_LANES)[number];
    start: number;
    shots: number;
    score: number;
    targets: Shown[];
    over: boolean;
  } | null = null;
  private readonly face = noOutline(toon('#ffffff', { map: bullseye() }));
  private readonly post = toon('#6b4a2f');
  private readonly pistol = buildPistol();
  private readonly blaster = this.pistol.group;
  private readonly ray = new THREE.Raycaster();
  /** Which way you're looking: round to the right, and up (radians). */
  private look = { side: 0, up: 0 };
  /** Holding the aim button, and how far into aiming (0–1, eased). */
  private aimHeld = false;
  private ads = 0;
  /** When Esc last let go of the mouse (so that same Esc doesn't end the round too). */
  private unlockedAt = 0;
  private kick = 0;
  private readonly hud = h('div', { className: 'range-hud', hidden: true });
  private readonly cross = h('div', { className: 'range-cross paint-cross', hidden: true });
  private readonly card = h('div', { className: 'range-card', hidden: true });
  private cardUntil = 0;

  constructor(
    private readonly camera: THREE.PerspectiveCamera,
    private readonly canvas: HTMLElement,
    ui: HTMLElement,
    /** A shot fired: tell the server. */
    private readonly send: (t: number, hit: { id: number; u: number; v: number } | null) => void,
  ) {
    ui.append(this.hud, this.cross, this.card);
    this.group.add(this.blaster);
    this.blaster.visible = false;
    canvas.addEventListener('mousemove', (e) => {
      if (!this.active || !this.locked) return;
      const turn = TURN * (this.fov / FOV_HIP);
      const { clamp } = THREE.MathUtils;
      this.look.side = clamp(this.look.side + e.movementX * turn, -LOOK.side, LOOK.side);
      this.look.up = clamp(this.look.up - e.movementY * turn, LOOK.down, LOOK.up);
    });
    // Mouse events, not pointer events: those don't report a second button going down.
    canvas.addEventListener('mousedown', (e) => {
      if (!this.active) return;
      if (!this.locked) {
        if (e.button === 0) this.grabMouse();
        return;
      }
      if (e.button === 0) this.fire();
      if (e.button === 2) this.aimHeld = true;
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 2) this.aimHeld = false;
    });
    canvas.addEventListener('contextmenu', (e) => {
      if (this.busy) e.preventDefault();
    });
    document.addEventListener('pointerlockchange', () => {
      if (this.locked) return;
      this.unlockedAt = performance.now();
      this.aimHeld = false;
    });
  }

  private get locked(): boolean {
    return document.pointerLockElement === this.canvas;
  }

  private grabMouse(): void {
    // Refused if you haven't just clicked or pressed something: then a click does it.
    void Promise.resolve(this.canvas.requestPointerLock?.()).catch(() => {});
  }

  /** Esc: lets go of the mouse first; with it already free, true to end the round. */
  escape(): boolean {
    if (this.locked) {
      document.exitPointerLock();
      return false;
    }
    return performance.now() - this.unlockedAt > 400;
  }

  /** The camera's field of view, zoomed in while aiming. */
  get fov(): number {
    return FOV_HIP + (FOV_ADS - FOV_HIP) * this.ads;
  }

  get active(): boolean {
    return !!this.round && !this.round.over;
  }

  /** Shooting, or waiting for the result: the player stays at the lane. */
  get busy(): boolean {
    return !!this.round;
  }

  /** Where the camera stands for this lane. */
  shot(): CameraShot | null {
    const r = this.round;
    if (!r) return null;
    const { side, up } = this.look;
    // Each shot throws your view up a touch, less when you're aiming.
    const pitch = up + this.kick * 0.012 * (1 - this.ads * 0.6);
    const position = new THREE.Vector3(r.lane.x, EYE.y, RANGE_LINE_Z + EYE.back);
    const ahead = new THREE.Vector3(
      Math.sin(side) * Math.cos(pitch),
      Math.sin(pitch),
      -Math.cos(side) * Math.cos(pitch),
    );
    return { position, lookAt: position.clone().add(ahead) };
  }

  start(lane: number, seed: number): void {
    this.clear();
    const at = RANGE_LANES[lane]!;
    const targets = rangeTargets(seed).map((target) => {
      const root = new THREE.Group();
      root.position.set(at.x + target.x, 0, RANGE_LINE_Z - RANGE_DISTANCES[target.far]!);
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, TARGET_HEIGHT, 0.1), this.post);
      post.position.set(0, TARGET_HEIGHT / 2, -0.06);
      root.add(post);
      const face = new THREE.Mesh(new THREE.CircleGeometry(TARGET_RADIUS, 32), this.face);
      face.position.y = TARGET_HEIGHT;
      root.add(face);
      root.rotation.x = -Math.PI / 2;
      root.visible = false;
      this.group.add(root);
      return { target, root, face, hitAt: null };
    });
    this.round = { lane: at, start: performance.now(), shots: 0, score: 0, targets, over: false };
    this.blaster.visible = true;
    this.hud.hidden = false;
    this.cross.hidden = false;
    this.card.hidden = true;
    this.look = { side: 0, up: -0.03 };
    this.grabMouse();
    sound.play('countdown');
  }

  private get ms(): number {
    return this.round ? performance.now() - this.round.start : 0;
  }

  /** Fire through the crosshair, in the middle of the view. */
  private fire(): void {
    const r = this.round!;
    if (r.shots >= RANGE_AMMO) return;
    const ms = this.ms;
    r.shots++;
    this.kick = 1;
    sound.play('shot');
    this.ray.setFromCamera(new THREE.Vector2(0, 0), this.camera);
    const live = r.targets.filter((s) => s.hitAt === null && targetUp(s.target, ms));
    const [hit] = this.ray.intersectObjects(
      live.map((s) => s.face),
      false,
    );
    const shown = hit && live.find((s) => s.face === hit.object);
    if (!hit || !shown) {
      this.send(ms, null);
      return;
    }
    const centre = shown.face.getWorldPosition(new THREE.Vector3());
    const u = hit.point.x - centre.x;
    const v = hit.point.y - centre.y;
    const points = rangePoints(shown.target, u, v);
    shown.hitAt = ms;
    r.score += points;
    this.send(ms, { id: shown.target.id, u, v });
    sound.play(points >= 10 ? 'go' : 'yourTurn');
    const rect = this.canvas.getBoundingClientRect();
    this.popup(rect.left + rect.width / 2, rect.top + rect.height / 2, points);
  }

  private popup(x: number, y: number, points: number): void {
    const el = h(
      'div',
      { className: 'range-points' },
      points >= 10 ? `🎯 +${points}` : `+${points}`,
    );
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    this.hud.parentElement?.append(el);
    window.setTimeout(() => el.remove(), 900);
  }

  /** Each frame: targets up and down, the blaster, the HUD. True once the round's over. */
  frame(dt: number): boolean {
    const r = this.round;
    this.kick = Math.max(0, this.kick - dt * 9);
    this.ads += ((this.active && this.aimHeld ? 1 : 0) - this.ads) * Math.min(1, dt * 14);
    this.cross.classList.toggle('ads', this.ads > 0.5);
    if (!r) {
      if (!this.card.hidden && performance.now() > this.cardUntil) this.card.hidden = true;
      return false;
    }
    const ms = this.ms;
    for (const s of r.targets) {
      const t = s.target;
      const down = s.hitAt ?? t.downAt;
      const rising = Math.min(1, Math.max(0, (ms - t.upAt) / TARGET_FLIP_MS));
      const falling = Math.min(1, Math.max(0, (ms - down) / TARGET_FLIP_MS));
      const up = rising * (1 - falling);
      s.root.visible = up > 0;
      s.root.rotation.x = (-Math.PI / 2) * (1 - up);
      s.root.position.x = r.lane.x + targetAcross(t, ms);
    }
    this.placeBlaster();
    const left = Math.max(0, Math.ceil((RANGE_ROUND_MS - ms) / 1000));
    this.hud.textContent = `⏱ ${left}s   ·   🔫 ${RANGE_AMMO - r.shots}   ·   ⭐ ${r.score}${
      this.locked ? '' : '\nClick to play · Left fire · Right aim · Esc again to stop'
    }`;
    const over = !r.over && (ms >= RANGE_ROUND_MS || r.shots >= RANGE_AMMO);
    if (over) r.over = true;
    return over;
  }

  /** The pistol: low on the right of the view, or up at your eye to aim down its sights. */
  private placeBlaster(): void {
    const cam = this.camera;
    const forward = cam.getWorldDirection(new THREE.Vector3());
    const right = new THREE.Vector3().crossVectors(forward, cam.up).normalize();
    const down = new THREE.Vector3().crossVectors(right, forward).normalize().negate();
    const at = cam.position
      .clone()
      .addScaledVector(forward, 0.5 - this.kick * 0.04)
      .addScaledVector(right, 0.14 * (1 - this.ads))
      .addScaledVector(down, 0.13 + (SIGHTS - 0.13) * this.ads);
    this.blaster.position.copy(at);
    this.blaster.lookAt(at.clone().add(forward));
    // The muzzle jumps, and the slide snaps back.
    this.blaster.rotateX(-this.kick * (0.3 - 0.22 * this.ads));
    this.pistol.slide.position.z = -0.045 * Math.max(0, this.kick * 2 - 1);
  }

  /** The server's settled up: show how it went, and put everything away. */
  result(m: { score: number; hits: number; shots: number; prize: number; best: number }): void {
    this.clear();
    this.card.replaceChildren(
      h('strong', {}, '🎯 Round over!'),
      h('div', { className: 'range-score' }, `${m.score}`),
      h('div', {}, `${m.hits} hits from ${m.shots} shots`),
      h(
        'div',
        { className: 'range-prize' },
        m.prize > 0 ? `+${m.prize} cash` : 'No prize this time',
      ),
      h('div', { className: 'range-best' }, `Best today: ${m.best}`),
      h('div', { className: 'range-again' }, 'E: another round · walk away to leave'),
    );
    this.card.hidden = false;
    this.cardUntil = performance.now() + 7000;
    sound.play(m.prize > 0 ? 'chips' : 'click');
  }

  private clear(): void {
    if (this.round) for (const s of this.round.targets) this.group.remove(s.root);
    this.round = null;
    this.blaster.visible = false;
    this.hud.hidden = true;
    this.cross.hidden = true;
    this.aimHeld = false;
    if (this.locked) document.exitPointerLock();
  }

  /** Someone else fired at the range: a bang from their lane. */
  heard(lane: number): void {
    const at = RANGE_LANES[lane];
    if (at) sound.play('shot', { at: { x: at.x, z: at.z, level: 0 } });
  }
}
