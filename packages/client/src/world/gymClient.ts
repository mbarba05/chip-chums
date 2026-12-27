/**
 * Working out at Paw Power Gym (see the shared body.ts). Step up to a machine and press E to
 * start a set (the server takes the fee and holds the machine for you), then:
 *
 * - Treadmill: tap A and D in turn to keep your critter running; every step counts. 20 s.
 * - Bench press and punching bag: a marker sweeps along a bar and a green zone drifts about
 *   on it; press Space while the marker's in the green. Ten tries, then the set's done.
 *
 * Everyone on a machine is posed on it, on every screen: running on the treadmill, lying on
 * the bench pressing the bar, or boxing the bag (which swings when it's hit). The bag and the
 * barbell are drawn here, not with the rest of the gym, because they move.
 *
 * When the set's over the reps go to the server, which turns them into fitness. Esc stops a
 * set early (no credit).
 */
import * as THREE from 'three';
import {
  GYM_EQUIPMENT,
  GYM_INFO,
  GYM_SET_FEE,
  GYM_SET_MS,
  LIFT_TRIES,
  liftMarker,
  liftZone,
  liftZoneCenter,
  type GymStation,
  shownLevel,
  HEALTH_PER_LEVEL,
} from '@chip-chums/shared';
import { sound } from '../audio/sound';
import type { CharacterRig } from '../characters/character';
import type { Input } from '../engine/input';
import { addMesh, toon } from '../style/toon';
import { h } from '../ui/dom';
import type { InteractionPoint } from './interactions';
import { SHOP_CEILING } from './shopInterior';

type Equipment = (typeof GYM_EQUIPMENT)[number];

/** A pause after each try before the next. */
const LIFT_REST_MS = 650;
/** One press of the bar (down to the chest and back up), and one punch, in seconds. */
const REP_SECONDS = 0.9;
const PUNCH_SECONDS = 0.28;
/** Lying on the bench: how high the middle of the body is. */
const BENCH_BACK_Y = 0.81;
/** Arm length (shoulder to paw), for where the bar sits in the paws. */
const ARM_REACH = 0.68;

interface GymSet {
  machine: Equipment;
  start: number;
  reps: number;
  /** Treadmill: the last foot (A or D), and how fast you're going (steps a second). */
  foot: 'KeyA' | 'KeyD' | null;
  pace: number;
  /** Lifting: tries so far, when this one started, and where its green zone starts. */
  tries: number;
  tryAt: number;
  zoneStart: number;
  sent: boolean;
}

/** The last rep or punch on a machine (for the animation), in seconds on the frame clock. */
interface Motion {
  at: number;
  good: boolean;
  /** Which paw punched last. */
  paw: number;
}

export interface GymHost {
  rig(): CharacterRig;
  /** Anyone's rig, by player id. */
  rigOf(id: string): CharacterRig | undefined;
  /** Stand here, facing this way, on the machine. */
  place(x: number, z: number, rotY: number): void;
  strength(): number;
  send(message: { type: 'gymStart'; spot: string } | { type: 'gymDone'; reps: number }): void;
  toast(text: string): void;
}

export class GymClient {
  readonly group = new THREE.Group();
  private set: GymSet | null = null;
  /** Who's on which machine (spot id → player id). */
  private readonly taken = new Map<string, string>();
  private readonly motion = new Map<string, Motion>();
  /** Rigs we've posed, to stand them back up when they're done. */
  private readonly posed = new Map<string, CharacterRig>();
  private readonly bag = new THREE.Group();
  private bagSwing = 0;
  private bagSpeed = 0;
  private readonly barbell = new THREE.Group();
  private readonly panel = h('div', { className: 'gym-panel', hidden: true });
  private readonly title = h('strong');
  private readonly how = h('div', { className: 'gym-how' });
  private readonly meter = h('div', { className: 'gym-meter' });
  private readonly zone = h('div', { className: 'gym-zone' });
  private readonly marker = h('div', { className: 'gym-marker' });
  private readonly count = h('div', { className: 'gym-count' });

  constructor(
    ui: HTMLElement,
    private readonly host: GymHost,
  ) {
    this.meter.append(this.zone, this.marker);
    this.panel.append(this.title, this.how, this.meter, this.count);
    ui.append(this.panel);
    this.buildBag();
    this.buildBarbell();
  }

  private get bagSpot(): Equipment {
    return GYM_EQUIPMENT.find((e) => e.station === 'bag')!;
  }
  private get benchSpot(): Equipment {
    return GYM_EQUIPMENT.find((e) => e.station === 'bench')!;
  }

  /** A heavy bag on a chain, hanging from a pivot at the ceiling so it can swing. */
  private buildBag(): void {
    const e = this.bagSpot;
    this.bag.position.set(e.x, SHOP_CEILING, e.z);
    const metal = toon('#b9bfcc');
    const red = toon('#e8414b');
    const dark = toon('#2a2a36');
    addMesh(this.bag, new THREE.CylinderGeometry(0.02, 0.02, 1.4, 6), metal, { y: -0.7 });
    addMesh(this.bag, new THREE.CylinderGeometry(0.4, 0.4, 0.12, 14), dark, { y: -1.42 });
    addMesh(this.bag, new THREE.CapsuleGeometry(0.38, 1.1, 6, 14), red, { y: -2.35 });
    this.group.add(this.bag);
  }

  /** The bar with a plate on each end, along x. */
  private buildBarbell(): void {
    const metal = toon('#b9bfcc');
    const dark = toon('#2a2a36');
    const bar = addMesh(this.barbell, new THREE.CylinderGeometry(0.03, 0.03, 1.8, 8), metal, {});
    bar.rotation.z = Math.PI / 2;
    for (const s of [-1, 1]) {
      const plate = addMesh(this.barbell, new THREE.CylinderGeometry(0.25, 0.25, 0.08, 16), dark, {
        x: s * 0.75,
      });
      plate.rotation.z = Math.PI / 2;
    }
    this.rackBar();
    this.group.add(this.barbell);
  }

  /** The bar back on the rack. */
  private rackBar(): void {
    const e = this.benchSpot;
    this.barbell.position.set(e.x, 1.25, e.z - 0.45);
  }

  get busy(): boolean {
    return this.set !== null;
  }

  /** The machines nobody's on, for the "press E" prompt. */
  points(me: string | null): InteractionPoint[] {
    return GYM_EQUIPMENT.filter((e) => !this.taken.has(e.id) || this.taken.get(e.id) === me).map(
      (e) => {
        const info = GYM_INFO[e.station];
        return {
          id: e.id,
          x: e.spot.x,
          z: e.spot.z,
          radius: 1.4,
          label: `${info.emoji} ${info.name}: train ${info.trains}`,
          detail:
            e.station === 'treadmill'
              ? `${GYM_SET_FEE} cash a set · ${GYM_SET_MS / 1000}s`
              : `${GYM_SET_FEE} cash a set · ${LIFT_TRIES} tries`,
          kind: 'workout',
          level: 0,
        };
      },
    );
  }

  /** Someone got on (or off) a machine. */
  onUse(playerId: string, spot: string | null, me: string | null): void {
    for (const [id, who] of this.taken)
      if (who === playerId) {
        this.taken.delete(id);
        this.motion.delete(id);
        this.release(id);
      }
    if (spot) this.taken.set(spot, playerId);
    if (playerId !== me) return;
    if (spot) this.begin(spot);
    else if (this.set) this.end();
  }

  private begin(spotId: string): void {
    const machine = GYM_EQUIPMENT.find((e) => e.id === spotId);
    if (!machine) return;
    this.host.place(machine.spot.x, machine.spot.z, machine.rotY);
    const now = performance.now();
    this.set = {
      machine,
      start: now,
      reps: 0,
      foot: null,
      pace: 0,
      tries: 0,
      tryAt: now,
      zoneStart: Math.random(),
      sent: false,
    };
    const info = GYM_INFO[machine.station];
    this.title.textContent = `${info.emoji} ${info.name}`;
    this.how.textContent = `${info.how} · Esc to stop`;
    this.meter.classList.toggle('lift', machine.station !== 'treadmill');
    this.marker.classList.remove('good');
    this.panel.hidden = false;
    sound.play('countdown');
  }

  /** Every frame while on a machine: the mini-game. */
  frame(input: Input, time: number, dt: number): void {
    const s = this.set;
    if (!s) return;
    if (input.wasPressed('Escape')) return this.finish();
    const now = performance.now();
    const ms = now - s.start;
    if (s.machine.station === 'treadmill') {
      this.treadmill(s, input, time, dt);
      const left = Math.max(0, Math.ceil((GYM_SET_MS - ms) / 1000));
      this.count.textContent = `${s.reps} steps · ${left}s`;
      if (ms >= GYM_SET_MS) this.finish();
      return;
    }
    this.lift(s, input, now, time);
    const shown = Math.min(s.tries + 1, LIFT_TRIES);
    this.count.textContent = `${s.reps} good · try ${shown} of ${LIFT_TRIES}`;
    // All ten tries used (once the last one's played out), or out of time.
    if ((s.tries >= LIFT_TRIES && now >= s.tryAt) || ms >= GYM_SET_MS) this.finish();
  }

  private treadmill(s: GymSet, input: Input, time: number, dt: number): void {
    for (const key of ['KeyA', 'KeyD'] as const)
      if (input.wasPressed(key) && key !== s.foot) {
        s.foot = key;
        s.reps++;
        s.pace += 1;
      }
    // Steps in the last second or so, as a running speed.
    s.pace *= Math.exp(-dt * 1.2);
    this.host.rig().animate(time, Math.min(9, s.pace * 1.4));
    this.marker.style.left = `${Math.min(100, (s.pace / 6) * 100)}%`;
  }

  private lift(s: GymSet, input: Input, now: number, time: number): void {
    const into = now - s.tryAt;
    // Resting after a try: the bar and zone wait.
    if (into < 0) return;
    const strength = this.host.strength();
    const t = liftMarker(into);
    const z = liftZone(strength, liftZoneCenter(s.zoneStart, into, strength));
    this.marker.style.left = `${t * 100}%`;
    this.zone.style.left = `${z.from * 100}%`;
    this.zone.style.width = `${(z.to - z.from) * 100}%`;
    if (s.tries >= LIFT_TRIES || !input.wasPressed('Space')) return;
    const good = t >= z.from && t <= z.to;
    s.tries++;
    if (good) s.reps++;
    const last = this.motion.get(s.machine.id);
    this.motion.set(s.machine.id, { at: time, good, paw: last ? 1 - last.paw : 1 });
    if (s.machine.station === 'bag') {
      sound.play(good ? 'slap' : 'click');
      // A good punch sets the bag swinging.
      if (good) this.bagSpeed += 1.6;
    } else sound.play(good ? 'chips' : 'click');
    this.marker.classList.toggle('good', good);
    // A breather, then the marker starts again from the left and the zone moves.
    s.tryAt = now + LIFT_REST_MS;
    s.zoneStart = Math.random();
  }

  /**
   * After everyone's moved this frame: pose whoever's on a machine, swing the bag, and lift
   * the bar.
   */
  pose(time: number, dt: number, me: string | null): void {
    // The bag swings and settles.
    this.bagSpeed += (-this.bagSwing * 30 - this.bagSpeed * 2.2) * dt;
    this.bagSwing += this.bagSpeed * dt;
    this.bag.rotation.x = this.bagSwing * 0.25;
    let benched = false;
    for (const [spotId, playerId] of this.taken) {
      const machine = GYM_EQUIPMENT.find((e) => e.id === spotId);
      const mine = playerId === me;
      const rig = mine ? this.host.rig() : this.host.rigOf(playerId);
      if (!machine || !rig) continue;
      this.posed.set(spotId, rig);
      if (machine.station === 'treadmill') {
        // Our own pace comes from the mini-game; others just run.
        if (!mine) rig.animate(time, 6);
      } else if (machine.station === 'bench') {
        benched = true;
        this.poseBench(rig, machine, time, mine);
      } else this.poseBag(rig, machine, time, mine);
    }
    if (!benched) this.rackBar();
  }

  /** Lying on the bench, pressing the bar up from the chest. */
  private poseBench(rig: CharacterRig, e: Equipment, time: number, mine: boolean): void {
    // On our back along the bench, head at the rack, shoulders under the bar.
    rig.root.position.set(e.x, BENCH_BACK_Y, e.z - 0.45 + rig.arms[0]!.position.y);
    rig.setFists(true);
    rig.root.rotation.set(-Math.PI / 2, 0, 0);
    // Feet down either side of the end of the bench.
    rig.legs.forEach((leg, i) => leg.rotation.set(0.1, 0, (i ? 1 : -1) * 0.25));
    for (const knee of rig.knees) knee.rotation.x = 1.2;
    // How far the arms are bent (0 locked out, 1 bar on the chest).
    let bend = 0;
    const m = this.motion.get(e.id);
    if (!mine) {
      // Someone else's set: steady reps.
      bend = (1 - Math.cos(time * 3.5)) / 2;
    } else if (m && time - m.at < REP_SECONDS) {
      const t = (time - m.at) / REP_SECONDS;
      const up = (t - 0.4) / 0.6;
      // Down, then up: all the way for a good rep; a wobbly half press for a miss.
      if (t < 0.4) bend = t / 0.4;
      else if (m.good) bend = 1 - up;
      else bend = 1 - 0.45 * Math.sin(up * Math.PI) + Math.sin(time * 40) * 0.04;
    }
    bend = Math.min(1, Math.max(0, bend));
    for (const [i, arm] of rig.arms.entries()) {
      // The elbow drops as the bar comes down, so the paw stays under it.
      const drop = Math.acos(1 - bend * 0.5);
      arm.rotation.set(-Math.PI / 2 + drop, 0, (i ? 1 : -1) * 0.12);
      rig.elbows[i]!.rotation.x = -2 * drop;
    }
    const reach = ARM_REACH * (1 - bend * 0.5);
    this.barbell.position.set(e.x, BENCH_BACK_Y + reach + 0.05, e.z - 0.45);
  }

  /** Squared up to the bag, paws up, jabbing. */
  private poseBag(rig: CharacterRig, e: Equipment, time: number, mine: boolean): void {
    rig.root.rotation.y = e.rotY;
    rig.setFists(true);
    let m = this.motion.get(e.id);
    // Someone else's set: a punch every so often.
    if (!mine) {
      const beat = Math.floor(time / 0.7);
      m = { at: beat * 0.7, good: true, paw: beat % 2 };
    }
    for (const [i, arm] of rig.arms.entries()) {
      // The guard: paws up in front of the chin.
      let x = -0.75;
      let elbow = -1.5;
      let z = (i ? -1 : 1) * 0.35;
      if (m && m.paw === i && time - m.at < PUNCH_SECONDS) {
        // Straight out and back.
        const k = Math.sin(((time - m.at) / PUNCH_SECONDS) * Math.PI);
        x = -0.75 - 0.85 * k;
        elbow = -1.5 * (1 - k);
        z *= 1 - k;
      }
      arm.rotation.set(x, 0, z);
      rig.elbows[i]!.rotation.x = elbow;
    }
  }

  /** Back on their feet: undo the pose. */
  private release(spotId: string): void {
    const rig = this.posed.get(spotId);
    this.posed.delete(spotId);
    if (!rig) return;
    rig.root.rotation.x = 0;
    rig.setFists(false);
    for (const leg of rig.legs) leg.rotation.set(0, 0, 0);
    if (GYM_EQUIPMENT.find((e) => e.id === spotId)?.station === 'bench') this.rackBar();
  }

  /** Time's up, the tries are used, or Esc: tell the server how it went. */
  private finish(): void {
    const s = this.set;
    if (!s || s.sent) return;
    s.sent = true;
    this.host.send({ type: 'gymDone', reps: s.reps });
    this.end();
  }

  private end(): void {
    this.set = null;
    this.panel.hidden = true;
  }

  result(
    m: { station: GymStation; reps: number; xp: number; leveled: boolean },
    level: number,
  ): void {
    const trains = GYM_INFO[m.station].trains;
    this.host.toast(
      m.leveled
        ? `🎉 ${trains[0]!.toUpperCase()}${trains.slice(1)} up to level ${shownLevel(level)}! +${HEALTH_PER_LEVEL} health${trains === 'endurance' ? ', and more stamina' : ', and a harder slap'}`
        : `💪 Set done: ${m.reps} reps, +${m.xp} ${trains} xp`,
    );
    sound.play(m.leveled ? 'chips' : 'register');
  }
}
