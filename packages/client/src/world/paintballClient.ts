/**
 * Paintball at Splat Park, on screen (see the shared paintball.ts). The server runs the match
 * and settles every shot; this draws it: the computer players (bots) running about, paint
 * balls flying and bursting, splats on the bunkers and the ground, the crosshair, the match
 * clock and scores, and the scoreboard at the end.
 *
 * Aiming is the camera: a ball flies the way the camera looks (through the crosshair in the
 * middle of the view). Click (without dragging) to fire; drag to look round as usual.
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
} from '@chip-chums/shared';
import { sound } from '../audio/sound';
import { showBubble } from '../characters/bubble';
import { buildCharacter, type CharacterRig } from '../characters/character';
import { h } from '../ui/dom';
import { noOutline, toon } from '../style/toon';
import type { InteractionPoint } from './interactions';
import { buildBlaster } from './rangeClient';

/** The most splats left lying about (the oldest go first). */
const MAX_SPLATS = 80;
/** Where a ball flies, above the ground. */
const BALL_Y = 1.25;

interface Ball {
  mesh: THREE.Mesh;
  from: THREE.Vector3;
  to: THREE.Vector3;
  t: number;
  seconds: number;
  hit: string | null;
  color: string;
  ground: boolean;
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
  send(
    message: { type: 'paintJoin' } | { type: 'paintLeave' } | { type: 'paintShot'; yaw: number },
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
  private match: PaintMatchView | null = null;
  private readonly bots = new Map<string, Bot>();
  private readonly balls: Ball[] = [];
  private readonly splats: THREE.Mesh[] = [];
  private readonly ballGeo = new THREE.SphereGeometry(0.09, 8, 6);
  private readonly splatGeo = new THREE.CircleGeometry(0.32, 9);
  private readonly materials = new Map<string, THREE.Material>();
  private readonly gun = buildBlaster();
  /** We're out (tagged) until then (performance.now ms). */
  private outUntil = 0;
  private lastFire = 0;
  private down: { x: number; y: number } | null = null;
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

  constructor(
    private readonly camera: THREE.PerspectiveCamera,
    canvas: HTMLElement,
    ui: HTMLElement,
    private readonly host: PaintHost,
  ) {
    ui.append(this.hud, this.cross, this.card);
    this.gun.scale.setScalar(2.6);
    this.gun.traverse((o) => (o.renderOrder = 0));
    // A click (not a drag) fires.
    canvas.addEventListener('pointerdown', (e) => {
      if (e.button === 0) this.down = { x: e.clientX, y: e.clientY };
    });
    canvas.addEventListener('pointerup', (e) => {
      const d = this.down;
      this.down = null;
      if (!d || e.button !== 0 || !this.playing) return;
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) this.fire();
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
      sound.play('countdown');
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
    const rig = this.host.rigOf(this.host.me() ?? '');
    rig?.hold(null);
    this.hud.hidden = true;
    this.cross.hidden = true;
  }

  onBots(list: Array<{ id: string; x: number; z: number; rotY: number }>): void {
    for (const b of list) {
      let bot = this.bots.get(b.id);
      if (!bot) {
        const rig = buildCharacter(lookFor(seeded(b.id)));
        rig.hold(this.botGun());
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
    }
    if (!list.length) {
      for (const bot of this.bots.values()) this.group.remove(bot.rig.root);
      this.bots.clear();
    }
  }

  private botGun(): THREE.Group {
    const g = buildBlaster();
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
      m = noOutline(toon(color));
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
    hit: string | null;
  }): void {
    const color = this.colorOf(m.by);
    const from = new THREE.Vector3(m.from.x, BALL_Y, m.from.z);
    const to = new THREE.Vector3(m.to.x, BALL_Y, m.to.z);
    const length = from.distanceTo(to);
    const mesh = new THREE.Mesh(this.ballGeo, this.material(color));
    mesh.position.copy(from);
    this.group.add(mesh);
    this.balls.push({
      mesh,
      from,
      to,
      t: 0,
      seconds: Math.max(0.05, length / PAINT_SPEED),
      hit: m.hit,
      color,
      // Flew its full range without hitting anything: it lands on the ground.
      ground: !m.hit && length >= PAINT_RANGE - 0.05,
    });
    const at = { x: m.from.x, z: m.from.z, level: 0 };
    if (m.by !== this.host.me()) sound.play('pop', { at });
    // Face the way they fired.
    const bot = this.bots.get(m.by);
    if (bot) bot.rotY = Math.atan2(m.to.x - m.from.x, m.to.z - m.from.z);
    if (m.hit && m.hit === this.host.me()) {
      this.outUntil = performance.now() + PAINT_OUT_MS;
      const by = this.match?.fighters.find((f) => f.id === m.by)?.name ?? 'Someone';
      this.host.toast(`🎨 Splat! ${by} got you. Back in ${PAINT_OUT_MS / 1000}s…`);
    }
  }

  /** Back in after a tag (or put on the field on joining). */
  onRespawn(m: { id: string; x: number; z: number }): void {
    if (m.id === this.host.me()) {
      this.outUntil = 0;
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

  /** Fire the way the camera looks. */
  private fire(): void {
    const now = performance.now();
    if (this.out || now - this.lastFire < PAINT_FIRE_MS) return;
    this.lastFire = now;
    const me = this.host.rigOf(this.host.me() ?? '');
    if (!me) return;
    const p = me.root.position;
    const c = this.camera.position;
    const yaw = Math.atan2(p.x - c.x, p.z - c.z);
    me.root.rotation.y = yaw;
    this.host.send({ type: 'paintShot', yaw });
    sound.play('pop');
  }

  /** Every frame: balls, splats, bots, the HUD. */
  frame(dt: number, time: number): void {
    // Balls in flight.
    for (let i = this.balls.length - 1; i >= 0; i--) {
      const b = this.balls[i]!;
      b.t += dt / b.seconds;
      if (b.t < 1) {
        b.mesh.position.lerpVectors(b.from, b.to, b.t);
        if (b.ground) b.mesh.position.y = BALL_Y * (1 - b.t * b.t) + 0.05;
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
      (outFor > 0 ? `\nOUT: back in ${outFor}…` : '');
    if (line !== this.lastHud) {
      this.lastHud = line;
      this.hud.textContent = line;
    }
    this.hud.hidden = false;
    this.cross.hidden = this.out;
  }

  /** A ball bursts: on someone, a bunker, or the ground. */
  private burst(b: Ball): void {
    const at = { x: b.to.x, z: b.to.z, level: 0 };
    sound.play('splat', { at });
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
    const splat = new THREE.Mesh(this.splatGeo, this.material(b.color));
    splat.castShadow = false;
    if (b.ground) {
      splat.position.set(b.to.x, 0.03, b.to.z);
      splat.rotation.x = -Math.PI / 2;
    } else {
      // On whatever stopped it, facing back the way it came.
      const back = b.from.clone().sub(b.to).setY(0).normalize();
      splat.position.copy(b.to).addScaledVector(back, 0.05);
      splat.rotation.y = Math.atan2(back.x, back.z);
    }
    splat.rotation.z = Math.random() * Math.PI;
    this.group.add(splat);
    this.splats.push(splat);
    if (this.splats.length > MAX_SPLATS) this.group.remove(this.splats.shift()!);
  }

  /** Quit the match (Esc). */
  quit(): void {
    if (this.playing) this.host.send({ type: 'paintLeave' });
  }
}
