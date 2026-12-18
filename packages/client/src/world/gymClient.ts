/**
 * Working out at Paw Power Gym (see the shared body.ts). Step up to a machine and press E to
 * start a set (the server takes the fee and holds the machine for you). Then, for the set's
 * time:
 *
 * - Treadmill: tap A and D in turn to keep your critter running; every step counts.
 * - Bench press and punching bag: a marker sweeps along a bar; press Space while it's in
 *   the green. Ten tries; every one in the green counts.
 *
 * When the time's up the reps go to the server, which turns them into fitness. Esc stops a
 * set early (no credit).
 */
import {
  GYM_EQUIPMENT,
  GYM_INFO,
  GYM_SET_FEE,
  GYM_SET_MS,
  LIFT_SWEEP_MS,
  LIFT_TRIES,
  liftMarker,
  liftZone,
  type GymStation,
} from '@chip-chums/shared';
import { sound } from '../audio/sound';
import type { CharacterRig } from '../characters/character';
import type { Input } from '../engine/input';
import { h } from '../ui/dom';
import type { InteractionPoint } from './interactions';

type Equipment = (typeof GYM_EQUIPMENT)[number];

/** A pause after each lift before the next try. */
const LIFT_REST_MS = 450;

interface GymSet {
  machine: Equipment;
  start: number;
  reps: number;
  /** Treadmill: the last foot (A or D), and how fast you're going (steps a second). */
  foot: 'KeyA' | 'KeyD' | null;
  pace: number;
  /** Lifting: tries so far, and when this one started. */
  tries: number;
  tryAt: number;
  sent: boolean;
}

export interface GymHost {
  rig(): CharacterRig;
  /** Stand here, facing this way, on the machine. */
  place(x: number, z: number, rotY: number): void;
  strength(): number;
  send(message: { type: 'gymStart'; spot: string } | { type: 'gymDone'; reps: number }): void;
  toast(text: string): void;
}

export class GymClient {
  private set: GymSet | null = null;
  /** Who's on which machine (by spot id). */
  private readonly taken = new Map<string, string>();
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
          detail: `${GYM_SET_FEE} cash a set · ${GYM_SET_MS / 1000}s`,
          kind: 'workout',
          level: 0,
        };
      },
    );
  }

  /** Someone got on (or off) a machine. */
  onUse(playerId: string, spot: string | null, me: string | null): void {
    for (const [id, who] of this.taken) if (who === playerId) this.taken.delete(id);
    if (spot) this.taken.set(spot, playerId);
    if (playerId !== me) return;
    if (spot) this.begin(spot);
    else if (this.set) this.end(false);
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
      sent: false,
    };
    const info = GYM_INFO[machine.station];
    this.title.textContent = `${info.emoji} ${info.name}`;
    this.how.textContent = `${info.how} · Esc to stop`;
    const lifting = machine.station !== 'treadmill';
    this.meter.classList.toggle('lift', lifting);
    if (lifting) {
      const z = liftZone(this.host.strength());
      this.zone.style.left = `${z.from * 100}%`;
      this.zone.style.width = `${(z.to - z.from) * 100}%`;
    }
    this.panel.hidden = false;
    sound.play('countdown');
  }

  /** Every frame while on a machine. */
  frame(input: Input, time: number, dt: number): void {
    const s = this.set;
    if (!s) return;
    const now = performance.now();
    const ms = now - s.start;
    const rig = this.host.rig();
    if (input.wasPressed('Escape')) {
      this.finish();
      return;
    }
    if (s.machine.station === 'treadmill') this.treadmill(s, input, time, dt, rig);
    else this.lift(s, input, now, time, rig, s.machine.station);
    const left = Math.max(0, Math.ceil((GYM_SET_MS - ms) / 1000));
    this.count.textContent =
      s.machine.station === 'treadmill'
        ? `${s.reps} steps · ${left}s`
        : `${s.reps} / ${LIFT_TRIES} good · ${left}s`;
    if (ms >= GYM_SET_MS) this.finish();
  }

  private treadmill(s: GymSet, input: Input, time: number, dt: number, rig: CharacterRig): void {
    for (const key of ['KeyA', 'KeyD'] as const)
      if (input.wasPressed(key) && key !== s.foot) {
        s.foot = key;
        s.reps++;
        s.pace += 1;
      }
    // Steps in the last second or so, as a running speed.
    s.pace *= Math.exp(-dt * 1.2);
    const speed = Math.min(7, s.pace * 1.1);
    rig.animate(time, speed);
    this.marker.style.left = `${Math.min(100, (s.pace / 6) * 100)}%`;
  }

  private lift(
    s: GymSet,
    input: Input,
    now: number,
    time: number,
    rig: CharacterRig,
    station: GymStation,
  ): void {
    const resting = now - s.tryAt < 0;
    const t = liftMarker(Math.max(0, now - s.tryAt));
    this.marker.style.left = `${t * 100}%`;
    if (resting || s.tries >= LIFT_TRIES || !input.wasPressed('Space')) return;
    const z = liftZone(this.host.strength());
    const good = t >= z.from && t <= z.to;
    s.tries++;
    if (good) {
      s.reps++;
      sound.play(station === 'bag' ? 'slap' : 'chips');
    } else sound.play('click');
    if (station === 'bag') rig.gesture('slap', time);
    else if (good) rig.playEmote('cheer', time);
    this.marker.classList.toggle('good', good);
    // A breather, then the marker starts again from the left.
    s.tryAt = now + LIFT_REST_MS;
    void LIFT_SWEEP_MS;
  }

  /** Time's up (or Esc): tell the server how it went. */
  private finish(): void {
    const s = this.set;
    if (!s || s.sent) return;
    s.sent = true;
    this.host.send({ type: 'gymDone', reps: s.reps });
    this.end(true);
  }

  private end(_done: boolean): void {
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
        ? `🎉 ${trains[0]!.toUpperCase()}${trains.slice(1)} up to level ${level}! (+${m.xp} xp, ${m.reps} reps)`
        : `💪 GymSet done: ${m.reps} reps, +${m.xp} ${trains} xp`,
    );
    sound.play(m.leveled ? 'chips' : 'register');
  }
}
