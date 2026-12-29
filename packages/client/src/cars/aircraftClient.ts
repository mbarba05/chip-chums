/**
 * Flying, on this side: the aircraft you see, climbing in, the controls (predicted here with
 * the shared stepFlight, checked by the server), and floating down under a parachute.
 *
 * W/S faster and slower, A/D turn, Space up, C down, Shift for a boost, E to get out: on the
 * ground beside it, in the air into thin air. Fly into something and you're thrown clear,
 * with a parachute.
 */
import {
  AIRCRAFT,
  AIRCRAFT_IDS,
  AIRCRAFT_REACH,
  CASINO_FLOOR,
  CAR_OBSTACLES,
  ROOF_LEVEL,
  floorUnder,
  heightAt,
  landingSpeed,
  roofEdge,
  stepChute,
  stepFlight,
  type AircraftId,
  type AircraftView,
  type AirMove,
  type ChutePose,
  type Circle,
  type ClientMessage,
  type FlightPose,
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
import { buildAircraft, buildParachute, type AircraftParts } from '../world/aircraftModels';
import type { InteractionPoint } from '../world/interactions';
import { lerpMove } from './airLogic';

export interface AirHost {
  readonly me: string | null;
  readonly cash: number;
  readonly garage: Garage;
  readonly player: PlayerController;
  readonly input: Input;
  readonly orbit: OrbitCamera;
  readonly remotes: RemotePlayers;
  send(message: ClientMessage): void;
  toast(text: string): void;
  /** A puff of smoke. */
  puff(x: number, y: number, z: number, strength: number): void;
  /** Cars about, to taxi into. */
  cars(): Circle[][];
}

const SEND_RATE = 15;
/** How far back the camera sits. */
const FLY_DISTANCE = 14;
/** Seconds after letting go of a look before the camera heads back behind you. */
const RECENTRE_DELAY = 1;
const money = (n: number) => `$${n.toLocaleString('en-US')}`;

interface Entry {
  view: AircraftView;
  parts: AircraftParts;
  /** Where it's been lately, by this computer's clock, to draw it smoothly between. */
  trail: Array<AirMove & { t: number }>;
  /** Where it's drawn. */
  at: AirMove;
  /** How fast its propeller's going round, 0 to 1. */
  revs: number;
}
interface Chute {
  parts: THREE.Group;
  trail: Array<ChutePose & { t: number }>;
  at: ChutePose;
}

export class AircraftClient {
  private readonly group = new THREE.Group();
  private readonly crafts = new Map<string, Entry>();
  private readonly chutes = new Map<string, Chute>();
  private flying: { id: string; pose: FlightPose; grounded: boolean } | null = null;
  /** Under a parachute: where, and that we've told the server we're down. */
  private falling: { at: ChutePose; down: boolean } | null = null;
  /** Whoever's been put in a seat or a harness this frame. */
  private held = new Set<string>();
  private seq = 0;
  private sendTimer = 0;
  private lookIdle = 99;
  private walkDistance = 9;
  private readonly hud: HTMLElement;
  private readonly dials = h('div', { className: 'flight-dials' });
  private readonly note = h('div', { className: 'flight-note' });
  private readonly shop: HTMLElement;
  private readonly shelf = h('div', { className: 'hangar-shelf' });

  constructor(
    scene: THREE.Scene,
    ui: HTMLElement,
    private readonly host: AirHost,
  ) {
    this.group.name = 'aircraft';
    scene.add(this.group);
    this.hud = h('div', { className: 'flight-hud', hidden: true }, this.dials, this.note);
    this.shop = h(
      'div',
      { className: 'panel cashier hangar', hidden: true },
      h(
        'div',
        { className: 'cashier-head' },
        h('h2', {}, '✈️ Chip Field'),
        h('button', { className: 'btn small', onclick: () => this.closeShop() }, '✕'),
      ),
      h(
        'div',
        { className: 'cashier-speech' },
        '🦆 “Buy one and any like it out there is yours to fly, no fee, for good.”',
      ),
      this.shelf,
    );
    ui.append(this.hud, this.shop);
  }

  // ---------------------------------------------------------------- messages

  listen(conn: Connection): void {
    conn.on('aircraft', (m) => {
      this.clear();
      for (const a of m.aircraft) this.upsert(a);
    });
    conn.on('aircraftUpdate', (m) => {
      this.upsert(m.aircraft);
      const { me } = this.host;
      const { id, pilot } = m.aircraft;
      if (me && pilot === me && this.flying?.id !== id) this.startFlying(m.aircraft);
      else if (this.flying?.id === id && pilot !== me) this.stop();
    });
    conn.on('airMoves', (m) => {
      const t = performance.now();
      for (const a of m.aircraft) {
        const e = this.crafts.get(a.id);
        if (!e || a.id === this.flying?.id) continue;
        e.trail.push({ ...a, t });
        if (e.trail.length > 20) e.trail.shift();
      }
      for (const { id, x, y, z } of m.chutes) {
        const c = this.chutes.get(id);
        if (!c || id === this.host.me) continue;
        c.trail.push({ x, y, z, t });
        if (c.trail.length > 20) c.trail.shift();
      }
    });
    conn.on('airCorrection', (m) => {
      if (this.flying?.id !== m.id) return;
      const { x, y, z, rotY, pitch, roll } = m.at;
      this.flying.pose = { x, y, z, rotY, pitch, roll, speed: 0, climb: 0 };
    });
    conn.on('chuteOpen', (m) => {
      if (m.crash) this.boom(m.crash);
      this.openChute(m.playerId, m.at);
      if (m.playerId !== this.host.me) return;
      this.falling = { at: { ...m.at }, down: false };
      this.hold();
      this.host.toast(m.crash ? '💥 Out you pop! WASD to steer down' : '🪂 WASD to steer down');
    });
    conn.on('chuteGone', (m) => {
      const c = this.chutes.get(m.playerId);
      if (c) this.group.remove(c.parts);
      this.chutes.delete(m.playerId);
      if (m.playerId === this.host.me && this.falling) this.stop();
    });
  }

  private boom(at: ChutePose): void {
    for (const [dx, dy, dz] of [
      [0, 0.5, 0],
      [1.6, 1.4, 0.8],
      [-1.4, 1.2, -1],
      [0.2, 2.4, 0.4],
    ] as const)
      this.host.puff(at.x + dx, at.y + dy, at.z + dz, 1);
    sound.play('crash', { at: { x: at.x, z: at.z, level: 0 } });
  }

  private upsert(view: AircraftView): void {
    let e = this.crafts.get(view.id);
    if (!e) {
      const parts = buildAircraft(view.model);
      this.group.add(parts.root);
      e = { view, parts, trail: [], at: view, revs: 0 };
      this.crafts.set(view.id, e);
    }
    // Nobody in it: that's just where it is.
    if (!view.pilot) {
      e.trail = [];
      e.at = view;
    }
    e.view = view;
    this.fillShelf();
  }

  private openChute(id: string, at: ChutePose): void {
    const old = this.chutes.get(id);
    if (old) this.group.remove(old.parts);
    const parts = buildParachute();
    this.group.add(parts);
    this.chutes.set(id, { parts, trail: [], at: { ...at } });
  }

  private clear(): void {
    this.group.clear();
    this.crafts.clear();
    this.chutes.clear();
  }

  /** Left the lobby. */
  reset(): void {
    this.stop();
    this.closeShop();
    this.letGo(new Set());
    this.clear();
  }

  // ---------------------------------------------------------------- in and out

  /** In the air, or in something that could be. */
  get busy(): boolean {
    return this.flying !== null || this.falling !== null;
  }

  /** Whether this player's up in one (or under a parachute). */
  holds(id: string): boolean {
    return this.held.has(id);
  }

  /** How high up we are, for the haze and what's drawn (0 on the ground). */
  get height(): number {
    return this.flying?.pose.y ?? this.falling?.at.y ?? 0;
  }

  private hold(): void {
    const { player, orbit } = this.host;
    player.frozen = true;
    this.walkDistance = orbit.state.distance;
    orbit.state.distance = Math.max(orbit.state.distance, FLY_DISTANCE);
  }

  private startFlying(a: AircraftView): void {
    const { x, y, z, rotY } = a;
    this.flying = {
      id: a.id,
      pose: { x, y, z, rotY, pitch: 0, roll: 0, speed: 0, climb: 0 },
      grounded: true,
    };
    this.closeShop();
    this.hold();
    this.host.orbit.state.yaw = rotY + Math.PI;
    sound.play('engineStart');
    const heli = AIRCRAFT[a.model].kind === 'heli';
    this.host.toast(heli ? '🚁 Space to lift off' : '🛫 W to speed up, then Space to climb');
  }

  private stop(): void {
    if (!this.busy) return;
    this.flying = this.falling = null;
    const { player, orbit } = this.host;
    player.frozen = false;
    player.aloft = null;
    orbit.state.distance = this.walkDistance;
    this.hud.hidden = true;
    sound.setEngine(null);
  }

  // ---------------------------------------------------------------- every frame

  /** Fly, or drift: true while we're up to either (or taxiing). */
  frame(dt: number, looking: boolean): boolean {
    if (this.falling) this.fall(this.falling, dt);
    else if (this.flying) this.fly(this.flying, dt, looking);
    else return false;
    return true;
  }

  private fly(f: NonNullable<typeof this.flying>, dt: number, looking: boolean): void {
    const e = this.crafts.get(f.id);
    if (!e) return;
    const { input, player, orbit } = this.host;
    const model = AIRCRAFT[e.view.model];
    const axes = input.moveAxes();
    const step = stepFlight(
      f.pose,
      {
        throttle: axes.y,
        steer: -axes.x,
        lift: (input.isDown('Space') ? 1 : 0) - (input.isDown('KeyC') ? 1 : 0),
        boost: input.sprinting,
      },
      model,
      Math.min(dt, 0.1),
      f.pose.y < 5 ? this.solids(f.id) : [],
    );
    const { grounded, crash, ...pose } = step;
    if (grounded && !f.grounded && !crash) {
      sound.play('thud', { at: { x: pose.x, z: pose.z, level: 0 } });
      if (pose.speed > 5) this.host.puff(pose.x, pose.y + 0.2, pose.z, 0);
    }
    f.pose = pose;
    f.grounded = grounded;
    e.at = { ...pose, id: f.id };
    player.teleport(pose.x, pose.z, pose.rotY, 0);
    player.aloft = pose.y;
    sound.setEngine(model.maxSpeed * 0.45 + Math.abs(pose.speed) * 0.55, model.maxSpeed);
    // Look round while the mouse is held; let go, and it eases back behind you.
    this.lookIdle = looking ? 0 : this.lookIdle + dt;
    if (this.lookIdle > RECENTRE_DELAY && (Math.abs(pose.speed) > 1.5 || !grounded)) {
      const off = pose.rotY + Math.PI - orbit.state.yaw;
      const ease = Math.min(1, (this.lookIdle - RECENTRE_DELAY) / 0.6);
      orbit.state.yaw += Math.atan2(Math.sin(off), Math.cos(off)) * Math.min(1, dt * 3 * ease);
    }
    if (crash) {
      this.sendPose(f);
      this.host.send({ type: 'crashAircraft' });
      return;
    }
    if (input.wasPressed('KeyE')) {
      this.sendPose(f);
      this.host.send({ type: 'leaveAircraft' });
    }
    this.sendTimer += dt;
    if (this.sendTimer >= 1 / SEND_RATE) this.sendPose(f);
    this.showDials(model.id, f);
  }

  private sendPose({ pose }: NonNullable<typeof this.flying>): void {
    this.sendTimer = 0;
    const { x, y, z, rotY, pitch, roll, speed } = pose;
    this.host.send({ type: 'fly', seq: ++this.seq, x, y, z, rotY, pitch, roll, speed });
  }

  private showDials(id: AircraftId, { pose, grounded }: NonNullable<typeof this.flying>): void {
    const model = AIRCRAFT[id];
    const plane = model.kind === 'plane';
    const above = pose.y - floorUnder(pose.x, pose.z, pose.y);
    this.hud.hidden = false;
    this.dials.textContent = `${plane ? '✈️' : '🚁'} ${model.name}  ·  ${Math.round(Math.abs(pose.speed) * 3.6)} km/h  ·  ${Math.round(above)} m up`;
    const fast =
      plane && !grounded && above < 30 && pose.climb < -2 && pose.speed > landingSpeed(model);
    this.hud.classList.toggle('warn', fast);
    this.note.textContent = fast
      ? '⚠️ Too fast to land: hold S'
      : grounded && plane
        ? pose.speed >= model.takeoff
          ? 'Space to take off!'
          : 'W speed up · A/D steer · E get out'
        : `W/S speed · A/D turn · Space up · C down · Shift boost · E ${grounded ? 'get out' : 'jump out'}`;
  }

  private fall(f: NonNullable<typeof this.falling>, dt: number): void {
    const { input, player, orbit } = this.host;
    const chute = this.host.me ? this.chutes.get(this.host.me) : undefined;
    this.hud.hidden = true;
    if (f.down) return;
    // The way the camera looks is forward.
    const axes = input.moveAxes();
    const { yaw } = orbit.state;
    const dx = -Math.sin(yaw) * axes.y + Math.cos(yaw) * axes.x;
    const dz = -Math.cos(yaw) * axes.y - Math.sin(yaw) * axes.x;
    const next = stepChute(f.at, dx, dz, Math.min(dt, 0.1));
    if (next) f.at = next;
    else {
      f.down = true;
      this.host.send({ type: 'chute', ...f.at });
      this.host.send({ type: 'chuteDown' });
      sound.play('thud', { at: { x: f.at.x, z: f.at.z, level: 0 } });
    }
    if (chute) chute.at = { ...f.at };
    player.teleport(f.at.x, f.at.z, yaw + Math.PI, 0);
    player.aloft = f.at.y;
    this.sendTimer += dt;
    if (next && this.sendTimer >= 1 / SEND_RATE) {
      this.sendTimer = 0;
      this.host.send({ type: 'chute', ...f.at });
    }
    sound.setEngine(null);
  }

  /** What's on the ground to taxi into. */
  private solids(except: string): Circle[] {
    return [...CAR_OBSTACLES, ...this.host.cars().flat(), ...this.hulls(except).flat()];
  }

  /** The room each aircraft takes up on the ground, for walkers and cars to keep out of. */
  hulls(except?: string): Circle[][] {
    const out: Circle[][] = [];
    for (const [id, e] of this.crafts) {
      if (id === except || e.at.y > 3) continue;
      const { x, z, rotY } = e.at;
      out.push(
        [-1.6, 0, 1.6].map((d) => ({
          x: x + Math.sin(rotY) * d,
          z: z + Math.cos(rotY) * d,
          r: 0.9,
        })),
      );
    }
    return out;
  }

  /** Other people up in one, for the map. */
  pilots(): Array<{ x: number; z: number }> {
    return [...this.crafts.values()]
      .filter((e) => e.view.pilot && e.view.pilot !== this.host.me)
      .map((e) => e.at);
  }

  /** Put everything where it is, and everyone in their seats (after they've been moved). */
  update(now: number, time: number, dt: number): void {
    const { me, player, remotes } = this.host;
    const held = new Set<string>();
    const rigOf = (id: string) => (id === me ? player.rig : remotes.rig(id));
    for (const e of this.crafts.values()) {
      if (e.trail.length) e.at = lerpMove(e.trail, now - INTERP_DELAY_MS);
      const { root, spinners, seat } = e.parts;
      const { x, y, z, rotY, pitch, roll } = e.at;
      root.position.set(x, y, z);
      root.rotation.set(-pitch, rotY, roll);
      e.revs += ((e.view.pilot ? 1 : 0) - e.revs) * Math.min(1, dt * 1.5);
      for (const s of spinners) s.part.rotation[s.axis] += s.rate * e.revs * dt;
      const rig = e.view.pilot && rigOf(e.view.pilot);
      if (!e.view.pilot || !rig) continue;
      held.add(e.view.pilot);
      rig.setSitting(true, 0);
      rig.root.visible = true;
      root.updateMatrixWorld();
      rig.root.position.copy(root.localToWorld(seat.clone()));
      rig.root.rotation.copy(root.rotation);
    }
    for (const [id, c] of this.chutes) {
      if (c.trail.length) c.at = lerpMove(c.trail, now - INTERP_DELAY_MS);
      const sway = Math.sin(time * 1.7) * 0.08;
      c.parts.position.set(c.at.x, c.at.y, c.at.z);
      c.parts.rotation.z = sway;
      const rig = rigOf(id);
      if (!rig) continue;
      held.add(id);
      rig.setSitting(false);
      rig.root.visible = true;
      rig.root.position.set(c.at.x, c.at.y, c.at.z);
      rig.root.rotation.set(0, rig.root.rotation.y, sway);
    }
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
      if (!(id === me && player.seated)) rig.setSitting(false);
    }
    this.held = held;
  }

  // ---------------------------------------------------------------- walking up to one

  private owns = (id: AircraftId) => this.host.garage.aircraft?.includes(id) ?? false;

  nearby(): InteractionPoint | undefined {
    const { player, me } = this.host;
    const roof = player.level === ROOF_LEVEL;
    if (this.busy || (player.level !== 0 && !roof)) return undefined;
    const feet = heightAt(CASINO_FLOOR, player.x, player.z, player.level);
    let best: Entry | undefined;
    let least = AIRCRAFT_REACH - 0.2;
    for (const e of this.crafts.values()) {
      const d = Math.hypot(e.at.x - player.x, e.at.z - player.z);
      if (d < least && Math.abs(e.at.y - feet) < 2.5) [best, least] = [e, d];
    }
    if (!best) return roof ? this.edge() : undefined;
    const { id, model, pilot, hirer, x, z } = best.view;
    const { name, rent } = AIRCRAFT[model];
    const point = {
      id,
      x,
      z,
      radius: AIRCRAFT_REACH,
      kind: 'aircraft' as const,
      level: player.level,
    };
    if (pilot || (hirer && hirer !== me))
      return { ...point, label: `admire the ${name}`, detail: 'Somebody’s hired this one' };
    if (hirer === me || this.owns(model))
      return {
        ...point,
        label: `fly the ${name}`,
        detail: this.owns(model) ? 'All yours' : 'Hired',
      };
    return { ...point, label: `fly the ${name}`, detail: `${money(rent)} a flight · F to buy one` };
  }

  /** By the edge of a roof: off you go. */
  private edge(): InteractionPoint | undefined {
    const { x, z, rotY } = this.host.player;
    if (!roofEdge(x, z, rotY)) return undefined;
    return {
      id: 'roof-edge',
      kind: 'edge',
      level: ROOF_LEVEL,
      x,
      z,
      radius: 1,
      label: 'jump off',
      detail: 'You’ve got a parachute',
    };
  }

  interact(point: InteractionPoint): void {
    if (point.kind === 'edge') {
      // (Facing the way you jump, as far as the server knows too.)
      return this.host.send({ type: 'jumpOff' });
    }
    const e = this.crafts.get(point.id);
    if (!e || e.view.pilot || (e.view.hirer && e.view.hirer !== this.host.me)) return;
    this.host.send({ type: 'boardAircraft', id: point.id });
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
      ...AIRCRAFT_IDS.map((id) => {
        const m = AIRCRAFT[id];
        const mine = this.owns(id);
        return h(
          'div',
          { className: 'hangar-row' },
          h(
            'span',
            { className: 'hangar-icon' },
            m.kind === 'heli' ? '🚁' : id === 'stunt' ? '🛩️' : '✈️',
          ),
          h('div', { className: 'hangar-words' }, h('b', {}, m.name), h('small', {}, m.blurb)),
          h(
            'button',
            {
              className: 'btn small',
              disabled: mine || this.host.cash < m.price,
              onclick: () => this.host.send({ type: 'buyAircraft', model: id }),
            },
            mine ? 'Yours ✓' : `Buy ${money(m.price)}`,
          ),
        );
      }),
    );
  }
}
