/**
 * Shooting a round at Chip Range (see the shared range.ts). The camera stands behind your
 * lane looking downrange; a crosshair follows the mouse and a click fires. Targets flip up
 * and down on the round's schedule (from its seed, the same one the server checks hits
 * against), some sliding side to side. A toy blaster sits in the corner of the view and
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
import type { CameraShot } from '../engine/orbitCamera';

/** How high a target's middle stands. */
const TARGET_HEIGHT = 1.45;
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
  private readonly blaster = buildBlaster();
  private readonly ray = new THREE.Raycaster();
  private aim = { x: 0, y: 0 };
  private kick = 0;
  private readonly hud = h('div', { className: 'range-hud', hidden: true });
  private readonly cross = h('div', { className: 'range-cross', hidden: true });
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
    canvas.addEventListener('pointermove', (e) => {
      this.aim = { x: e.clientX, y: e.clientY };
      this.cross.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
    });
    canvas.addEventListener('pointerdown', (e) => {
      if (e.button === 0 && this.active) this.fire(e.clientX, e.clientY);
    });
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
    const k = this.kick;
    return {
      position: new THREE.Vector3(r.lane.x, EYE.y + k * 0.05, RANGE_LINE_Z + EYE.back),
      lookAt: new THREE.Vector3(r.lane.x, 1.3 + k * 0.12, RANGE_LINE_Z - 20),
    };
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
    this.canvas.style.cursor = 'none';
    sound.play('countdown');
  }

  private get ms(): number {
    return this.round ? performance.now() - this.round.start : 0;
  }

  private fire(px: number, py: number): void {
    const r = this.round!;
    if (r.shots >= RANGE_AMMO) return;
    const ms = this.ms;
    r.shots++;
    this.kick = 1;
    sound.play('shot');
    const rect = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((px - rect.left) / rect.width) * 2 - 1,
      -((py - rect.top) / rect.height) * 2 + 1,
    );
    this.ray.setFromCamera(ndc, this.camera);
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
    this.popup(px, py, points);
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
    this.hud.textContent = `⏱ ${left}s   ·   🔫 ${RANGE_AMMO - r.shots}   ·   ⭐ ${r.score}`;
    const over = !r.over && (ms >= RANGE_ROUND_MS || r.shots >= RANGE_AMMO);
    if (over) r.over = true;
    return over;
  }

  /** The toy blaster: low on the right of the view, pointing where you aim. */
  private placeBlaster(): void {
    const cam = this.camera;
    const rect = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((this.aim.x - rect.left) / rect.width) * 2 - 1,
      -((this.aim.y - rect.top) / rect.height) * 2 + 1,
    );
    this.ray.setFromCamera(ndc, cam);
    const forward = cam.getWorldDirection(new THREE.Vector3());
    const right = new THREE.Vector3().crossVectors(forward, cam.up).normalize();
    const down = new THREE.Vector3().crossVectors(right, forward).normalize().negate();
    const at = cam.position
      .clone()
      .addScaledVector(forward, 0.75 - this.kick * 0.08)
      .addScaledVector(right, 0.32)
      .addScaledVector(down, 0.28);
    this.blaster.position.copy(at);
    this.blaster.lookAt(at.clone().add(this.ray.ray.direction));
    this.blaster.rotateX(this.kick * 0.25);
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
    this.canvas.style.cursor = '';
  }

  /** Someone else fired at the range: a bang from their lane. */
  heard(lane: number): void {
    const at = RANGE_LANES[lane];
    if (at) sound.play('shot', { at: { x: at.x, z: at.z, level: 0 } });
  }
}

/** A chunky toy blaster: orange body, teal barrel, a little sight on top. */
export function buildBlaster(): THREE.Group {
  const g = new THREE.Group();
  const body = toon('#ff8a3d');
  const trim = toon('#3cc6c0');
  const dark = toon('#2a1f3d');
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = false;
    g.add(m);
    return m;
  };
  // lookAt points -z at the target... the group's +z faces where it looks, so build along +z.
  add(new THREE.BoxGeometry(0.09, 0.1, 0.26), body, 0, 0, 0);
  const barrel = add(new THREE.CylinderGeometry(0.03, 0.035, 0.22, 12), trim, 0, 0.015, 0.22);
  barrel.rotation.x = Math.PI / 2;
  add(new THREE.BoxGeometry(0.06, 0.14, 0.07), dark, 0, -0.1, -0.07).rotation.x = -0.35;
  add(new THREE.BoxGeometry(0.02, 0.03, 0.05), trim, 0, 0.065, 0.06);
  g.traverse((o) => {
    o.renderOrder = 10;
  });
  return g;
}
