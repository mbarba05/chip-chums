/**
 * Boats, on this side: the ones you see, climbing in, the controls (predicted here with the
 * shared stepBoat, checked by the server), and the water they throw up.
 *
 * W/S forward and back, A/D steer, Shift for a boost, E to get out: onto the pier if you're
 * alongside it, or over the side.
 */
import {
  BOARD_REACH,
  BOATS,
  BOAT_IDS,
  SEA_Y,
  boatHull,
  boatSpeed,
  fromBoat,
  inSea,
  stepBoat,
  type BoatId,
  type BoatMove,
  type BoatPose,
  type BoatView,
  type Circle,
  type ClientMessage,
  type Garage,
} from '@chip-chums/shared';
import * as THREE from 'three';
import { sound } from '../audio/sound';
import type { Input } from '../engine/input';
import type { OrbitCamera } from '../engine/orbitCamera';
import type { Connection } from '../net/connection';
import { INTERP_DELAY_MS } from '../net/interpolation';
import type { RemotePlayers } from '../net/remotePlayers';
import type { PlayerController } from '../player/playerController';
import { h } from '../ui/dom';
import { buildBoat, type BoatParts } from '../world/boatModels';
import type { InteractionPoint } from '../world/interactions';
import { Wake } from '../world/wake';
import { lerpMove } from './airLogic';

export interface BoatHost {
  readonly me: string | null;
  readonly cash: number;
  readonly garage: Garage;
  readonly player: PlayerController;
  readonly input: Input;
  readonly orbit: OrbitCamera;
  readonly remotes: RemotePlayers;
  send(message: ClientMessage): void;
  toast(text: string): void;
}

const SEND_RATE = 15;
/** How far back the camera sits. */
const SAIL_DISTANCE = 12;
/** Seconds after letting go of a look before the camera heads back behind you. */
const RECENTRE_DELAY = 1;
/** Boats further off than this aren't drawn (m): they're lost in the haze. */
const SEEN = 260;
const money = (n: number) => `$${n.toLocaleString('en-US')}`;

interface Entry {
  view: BoatView;
  parts: BoatParts;
  /** Where it's been lately, by this computer's clock, to draw it smoothly between. */
  trail: Array<BoatMove & { t: number }>;
  /** Where it's drawn. */
  at: BoatMove;
  /** Its nose up, and how far it's leaning, eased. */
  pitch: number;
  roll: number;
  /** Which way it pointed last frame. */
  was: number;
}

export class BoatClient {
  private readonly group = new THREE.Group();
  private readonly wake = new Wake();
  private readonly boats = new Map<string, Entry>();
  private sailing: { id: string; pose: BoatPose } | null = null;
  /** Whoever's sat in one, as of this frame. */
  private held = new Set<string>();
  private seq = 0;
  private sendTimer = 0;
  private lastSent = { x: NaN, z: NaN, rotY: NaN };
  private lookIdle = 99;
  private crashedAt = -Infinity;
  private walkDistance = 9;
  private readonly hud: HTMLElement;
  private readonly dials = h('div', { className: 'flight-dials' });
  private readonly shop: HTMLElement;
  private readonly shelf = h('div', { className: 'hangar-shelf' });

  constructor(
    scene: THREE.Scene,
    ui: HTMLElement,
    private readonly host: BoatHost,
  ) {
    this.group.name = 'boats';
    scene.add(this.group, this.wake.group);
    this.hud = h(
      'div',
      { className: 'flight-hud', hidden: true },
      this.dials,
      h('div', { className: 'flight-note' }, 'W/S go · A/D steer · Shift boost · E get out'),
    );
    this.shop = h(
      'div',
      { className: 'panel cashier hangar', hidden: true },
      h(
        'div',
        { className: 'cashier-head' },
        h('h2', {}, '⚓ Pier Boats'),
        h('button', { className: 'btn small', onclick: () => this.closeShop() }, '✕'),
      ),
      h(
        'div',
        { className: 'cashier-speech' },
        '🦦 “Buy one and any like it here is yours to take out, no fee, for good.”',
      ),
      this.shelf,
    );
    ui.append(this.hud, this.shop);
  }

  // ---------------------------------------------------------------- messages

  listen(conn: Connection): void {
    conn.on('boats', (m) => {
      this.clear();
      for (const b of m.boats) this.upsert(b);
    });
    conn.on('boatUpdate', (m) => {
      this.upsert(m.boat);
      const { me } = this.host;
      const { id, skipper } = m.boat;
      if (me && skipper === me && this.sailing?.id !== id) this.start(m.boat);
      else if (this.sailing?.id === id && skipper !== me) this.stop();
    });
    conn.on('boatMoves', (m) => {
      const t = performance.now();
      for (const b of m.boats) {
        const e = this.boats.get(b.id);
        if (!e || b.id === this.sailing?.id) continue;
        e.trail.push({ ...b, t });
        if (e.trail.length > 20) e.trail.shift();
      }
    });
    conn.on('boatCorrection', (m) => {
      if (this.sailing?.id !== m.at.id) return;
      const { x, z, rotY } = m.at;
      this.sailing.pose = { x, z, rotY, vx: 0, vz: 0 };
    });
    conn.on('garage', () => this.fillShelf());
  }

  private upsert(view: BoatView): void {
    let e = this.boats.get(view.id);
    if (!e) {
      const parts = buildBoat(view.model);
      this.group.add(parts.root);
      e = { view, parts, trail: [], at: view, pitch: 0, roll: 0, was: view.rotY };
      this.boats.set(view.id, e);
    }
    // Nobody in it: that's just where it is.
    if (!view.skipper) {
      e.trail = [];
      e.at = view;
    }
    e.view = view;
  }

  private clear(): void {
    this.group.clear();
    this.boats.clear();
    this.wake.clear();
  }

  /** Left the lobby. */
  reset(): void {
    this.stop();
    this.closeShop();
    this.letGo(new Set());
    this.clear();
  }

  // ---------------------------------------------------------------- in and out

  /** At the wheel of one. */
  get busy(): boolean {
    return this.sailing !== null;
  }

  /** Whether this player's in a boat (so they're not swimming). */
  holds(id: string): boolean {
    return this.held.has(id);
  }

  private start(b: BoatView): void {
    const { x, z, rotY } = b;
    const { player, orbit } = this.host;
    this.sailing = { id: b.id, pose: { x, z, rotY, vx: 0, vz: 0 } };
    this.closeShop();
    player.frozen = true;
    this.walkDistance = orbit.state.distance;
    orbit.state.distance = Math.max(orbit.state.distance, SAIL_DISTANCE);
    orbit.state.yaw = rotY + Math.PI;
    this.lookIdle = 99;
    sound.play('engineStart');
    this.host.toast(`${BOATS[b.model].icon} W to set off, Shift to go faster`);
  }

  private stop(): void {
    if (!this.sailing) return;
    this.sailing = null;
    const { player, orbit } = this.host;
    player.frozen = false;
    player.aloft = null;
    orbit.state.distance = this.walkDistance;
    this.hud.hidden = true;
    sound.setEngine(null);
    // (The server's already put us where we get out.)
    if (inSea(player.x, player.z)) sound.play('splash');
  }

  // ---------------------------------------------------------------- every frame

  /** Sail: true while we're at the wheel. */
  frame(dt: number, looking: boolean): boolean {
    const s = this.sailing;
    const e = s && this.boats.get(s.id);
    if (!s || !e) return false;
    const { input, player, orbit } = this.host;
    const model = BOATS[e.view.model];
    const axes = input.moveAxes();
    const { crash, ...pose } = stepBoat(
      s.pose,
      { throttle: axes.y, steer: -axes.x, boost: input.sprinting },
      model,
      Math.min(dt, 0.1),
      this.hulls(s.id).flat(),
    );
    s.pose = pose;
    const { x, z, rotY } = pose;
    const speed = boatSpeed(pose);
    e.at = { id: s.id, x, z, rotY, speed };
    const now = performance.now();
    if (crash && now - this.crashedAt > 700) {
      this.crashedAt = now;
      sound.play('thud', { at: { x, z, level: 0 } });
      sound.play('splash');
    }
    player.teleport(x, z, rotY, 0);
    player.aloft = SEA_Y + 0.4;
    sound.setEngine(model.maxSpeed * 0.3 + Math.abs(speed) * 0.7, model.maxSpeed);
    // Look round while the mouse is held; let go, and it eases back behind you.
    this.lookIdle = looking ? 0 : this.lookIdle + dt;
    if (this.lookIdle > RECENTRE_DELAY && Math.abs(speed) > 1.5) {
      const off = rotY + Math.PI - orbit.state.yaw;
      const ease = Math.min(1, (this.lookIdle - RECENTRE_DELAY) / 0.6);
      orbit.state.yaw += Math.atan2(Math.sin(off), Math.cos(off)) * Math.min(1, dt * 3 * ease);
    }
    this.sendTimer += dt;
    const out = input.wasPressed('KeyE');
    if (out || this.sendTimer >= 1 / SEND_RATE) this.sendPose(pose, speed);
    if (out) this.host.send({ type: 'leaveBoat' });
    this.hud.hidden = false;
    this.dials.textContent = `${model.icon} ${model.name}  ·  ${Math.round(Math.abs(speed) * 3.6)} km/h`;
    return true;
  }

  private sendPose({ x, z, rotY }: BoatPose, speed: number): void {
    this.sendTimer = 0;
    const last = this.lastSent;
    if (Math.hypot(x - last.x, z - last.z) < 0.01 && Math.abs(rotY - last.rotY) < 0.005) return;
    this.lastSent = { x, z, rotY };
    this.host.send({ type: 'sail', seq: ++this.seq, x, z, rotY, speed });
  }

  /** The room each boat takes up, for swimmers and other boats to keep out of. */
  hulls(except?: string): Circle[][] {
    return [...this.boats]
      .filter(([id]) => id !== except)
      .map(([, e]) => boatHull(e.at, BOATS[e.view.model]));
  }

  /** Other people out in one, for the map. */
  skippers(): Array<{ x: number; z: number }> {
    return [...this.boats.values()]
      .filter((e) => e.view.skipper && e.view.skipper !== this.host.me)
      .map((e) => e.at);
  }

  /** Put every boat where it is, and everyone in their seats (after they've been moved). */
  update(now: number, time: number, dt: number): void {
    const { me, player, remotes } = this.host;
    const held = new Set<string>();
    for (const e of this.boats.values()) {
      if (e.trail.length) e.at = lerpMove(e.trail, now - INTERP_DELAY_MS);
      const model = BOATS[e.view.model];
      const { x, z, rotY } = e.at;
      const { root, seat, wheel } = e.parts;
      const speed = e.view.skipper ? e.at.speed : 0;
      root.visible = Math.hypot(x - player.x, z - player.z) < SEEN;
      // Up on its stern as it goes, leaning into the turn, and rocking on the swell.
      const fast = Math.min(1, Math.abs(speed) / model.maxSpeed);
      const by = Math.atan2(Math.sin(rotY - e.was), Math.cos(rotY - e.was));
      const turning = dt > 0 ? Math.max(-1, Math.min(1, by / dt / model.turn)) : 0;
      e.was = rotY;
      const ease = Math.min(1, dt * 4);
      e.pitch += ((speed > 0 ? fast * 0.13 : 0) - e.pitch) * ease;
      e.roll += (-turning * fast * 0.28 - e.roll) * ease;
      const chop = 0.05 + fast * 0.05;
      const pace = 1.6 + fast * 6;
      root.position.set(x, SEA_Y + Math.sin(time * pace + x * 0.3) * chop, z);
      root.rotation.set(
        -e.pitch + Math.sin(time * 1.3 + z * 0.2) * 0.02,
        rotY,
        e.roll + Math.sin(time * 1.1 + x) * 0.025,
      );
      if (root.visible) {
        const back = model.length / 2;
        const stern = { x: x - Math.sin(rotY) * back, z: z - Math.cos(rotY) * back };
        this.wake.trail(e.view.id, stern.x, stern.z, rotY, model.width, speed);
      }
      const { skipper } = e.view;
      const rig = skipper && (skipper === me ? player.rig : remotes.rig(skipper));
      if (!skipper || !rig) continue;
      held.add(skipper);
      if (!this.held.has(skipper)) {
        rig.setSitting(true, 0);
        rig.drive(wheel);
      }
      rig.setSwim(false);
      rig.root.visible = root.visible;
      root.updateMatrixWorld();
      rig.root.position.copy(root.localToWorld(seat.clone()));
      rig.root.rotation.copy(root.rotation);
    }
    this.wake.update(dt);
    this.letGo(held);
    if (this.shopOpen && !this.nearby()) this.closeShop();
  }

  /** Whoever's just got out: up straight, on their feet. */
  private letGo(held: Set<string>): void {
    const { me, player, remotes } = this.host;
    for (const id of this.held) {
      if (held.has(id)) continue;
      const rig = id === me ? player.rig : remotes.rig(id);
      if (!rig) continue;
      rig.root.rotation.set(0, rig.root.rotation.y, 0, 'XYZ');
      rig.drive(null);
      if (!(id === me && player.seated)) rig.setSitting(false);
    }
    this.held = held;
  }

  // ---------------------------------------------------------------- getting up to one

  private owns = (id: BoatId) => this.host.garage.boats?.includes(id) ?? false;

  nearby(): InteractionPoint | undefined {
    const { player, me } = this.host;
    if (this.busy || player.level !== 0) return undefined;
    let best: Entry | undefined;
    let least = BOARD_REACH - 0.1;
    for (const e of this.boats.values()) {
      const d = fromBoat(player, e.at, BOATS[e.view.model]);
      if (d < least) [best, least] = [e, d];
    }
    if (!best) return undefined;
    const { id, model, skipper, hirer } = best.view;
    const { name, rent } = BOATS[model];
    const { x, z } = best.at;
    const point = { id, x, z, radius: BOARD_REACH, kind: 'boat' as const, level: 0 };
    if (skipper || (hirer && hirer !== me))
      return { ...point, label: `admire the ${name}`, detail: 'Somebody’s hired this one' };
    const label = `take out the ${name}`;
    if (this.owns(model)) return { ...point, label, detail: 'All yours' };
    if (hirer === me) return { ...point, label, detail: 'Hired · F to buy one' };
    return { ...point, label, detail: `${money(rent)} a trip · F to buy one` };
  }

  interact(point: InteractionPoint): void {
    const v = this.boats.get(point.id)?.view;
    if (!v || v.skipper || (v.hirer && v.hirer !== this.host.me)) return;
    this.host.send({ type: 'boardBoat', id: v.id });
  }

  // ---------------------------------------------------------------- buying one

  get shopOpen(): boolean {
    return !this.shop.hidden;
  }

  toggleShop(): void {
    this.shop.hidden = !this.shop.hidden;
    this.fillShelf();
  }

  closeShop(): void {
    this.shop.hidden = true;
  }

  /** Your cash, or what you own, changed. */
  fillShelf(): void {
    if (this.shop.hidden) return;
    this.shelf.replaceChildren(
      ...BOAT_IDS.map((id) => {
        const m = BOATS[id];
        const mine = this.owns(id);
        return h(
          'div',
          { className: 'hangar-row' },
          h('span', { className: 'hangar-icon' }, m.icon),
          h('div', { className: 'hangar-words' }, h('b', {}, m.name), h('small', {}, m.blurb)),
          h(
            'button',
            {
              className: 'btn small',
              disabled: mine || this.host.cash < m.price,
              onclick: () => this.host.send({ type: 'buyBoat', model: id }),
            },
            mine ? 'Yours ✓' : `Buy ${money(m.price)}`,
          ),
        );
      }),
    );
  }
}
