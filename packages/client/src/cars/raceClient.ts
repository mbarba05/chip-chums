/**
 * Racing at Chip Speedway, on this side: the "press R to race" hint at a
 * start line, the countdown with its start lights, the lap/time/position
 * readout, the results, and the computer's rival cars (drawn where the
 * shared schedule says they are, and solid to drive into).
 *
 * The server keeps the race; this only shows it. Race clocks arrive as "ms
 * since the green light when this was sent", and are turned into local
 * times on arrival.
 */
import {
  CAR_MODELS,
  RACE_JOIN_RANGE,
  TRACKS,
  TRACK_IDS,
  carHull,
  createRng,
  locateOnTrack,
  lookFor,
  rivalFinish,
  rivalPose,
  rivalProgress,
  type Circle,
  type ClientMessage,
  type RaceView,
  type TrackId,
} from '@chip-chums/shared';
import type * as THREE from 'three';
import { sound } from '../audio/sound';
import { setOnGround } from './onGround';
import { h } from '../ui/dom';
import { buildCharacter } from '../characters/character';
import { buildCarMesh } from '../world/carFleet';
import { dressCar, type CarDress } from '../world/realCars';
import { formatRaceTime, type SpeedwayScene } from '../world/speedway';

export interface RaceClientHost {
  send(message: ClientMessage): void;
  /** Our player id. */
  me(): string | null;
  /** The car we're driving, and where it is (null on foot). */
  driving(): { carId: string; x: number; z: number; rotY: number } | null;
}

interface LocalRace {
  view: RaceView;
  /** performance.now() at the green light (and when gathering ends). */
  greenAt: number;
  gatherEnds: number;
  /** The last countdown light we beeped for. */
  beeped: number;
  /** Played the cash register for our prize. */
  paidSound: boolean;
}

/** "1st", "2nd", "3rd", "4th"… */
function ordinal(n: number): string {
  const suffix = n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th';
  return `${n}${suffix}`;
}

/** What a track's podium pays, for the start-line hint. */
function prizeLine(track: TrackId): string {
  const [first, second, third] = TRACKS[track].prizes;
  return `🥇 ${first} · 🥈 ${second} · 🥉 ${third}`;
}

export class RaceClient {
  private readonly races = new Map<TrackId, LocalRace>();
  private readonly rivals = new Map<string, THREE.Group>();
  private readonly dresses = new Map<THREE.Object3D, CarDress>();
  private real = false;
  private readonly hud: HTMLElement;
  private readonly big: HTMLElement;

  constructor(
    private readonly scene: THREE.Scene,
    parent: HTMLElement,
    private readonly speedway: SpeedwayScene | null,
    private readonly host: RaceClientHost,
  ) {
    this.hud = h('div', { className: 'race-hud', hidden: true });
    this.big = h('div', { className: 'race-big', hidden: true });
    parent.append(this.hud, this.big);
  }

  /** A track's board of best times. */
  onRecords(track: TrackId, records: Array<{ name: string; ms: number }>): void {
    this.speedway?.setRecords(track, records);
  }

  /** A race started, moved on or ended. */
  onRace(track: TrackId, view: RaceView | null): void {
    if (!view) {
      this.races.delete(track);
      for (const [key, mesh] of this.rivals)
        if (key.startsWith(`${track}:`)) {
          this.scene.remove(mesh);
          this.dresses.get(mesh)?.dispose();
          this.dresses.delete(mesh);
          this.rivals.delete(key);
        }
      this.speedway?.setLights(track, 0);
      return;
    }
    const now = performance.now();
    const before = this.races.get(track);
    this.races.set(track, {
      view,
      greenAt: now - view.clockMs,
      gatherEnds: now + view.gatherMs,
      beeped: before?.beeped ?? 0,
      paidSound: before?.paidSound ?? false,
    });
    this.speedway?.setRecords(track, view.records);
    if (view.phase !== 'gathering')
      view.rivals.forEach((r) => {
        const key = `${track}:${r.index}`;
        if (this.rivals.has(key)) return;
        const rival = TRACKS[track].rivals[r.index]!;
        const parts = buildCarMesh(rival.model, rival.color);
        const mesh = parts.root;
        // Before the driver gets in: the realistic body hides the cartoon car's parts, not theirs.
        const dress = dressCar(parts, rival.model, rival.color);
        dress.show(this.real);
        this.dresses.set(mesh, dress);
        // Someone at the wheel: the same critter every race (their look comes from their name).
        if (parts.seat) {
          const driver = buildCharacter(lookFor(createRng(`rival:${rival.name}`).next));
          driver.setSitting(true, 0);
          driver.root.position.copy(parts.seat);
          driver.root.scale.setScalar(parts.seatScale);
          mesh.add(driver.root);
        }
        this.scene.add(mesh);
        this.rivals.set(key, mesh);
      });
  }

  /** Switch the rivals' cars to the realistic look, or back. */
  setReal(on: boolean): void {
    if (on === this.real) return;
    this.real = on;
    for (const d of this.dresses.values()) d.show(on);
  }

  /** The race we're in (not out of), if any. */
  private mine(): { track: TrackId; race: LocalRace; me: RaceView['racers'][number] } | null {
    const id = this.host.me();
    for (const [track, race] of this.races) {
      const me = race.view.racers.find((r) => r.id === id && !r.out);
      if (me) return { track, race, me };
    }
    return null;
  }

  /** The rivals' cars, as outlines to crash into. */
  hulls(): Circle[][] {
    const out: Circle[][] = [];
    for (const [track, race] of this.races)
      for (const r of race.view.rivals) {
        const mesh = this.rivals.get(`${track}:${r.index}`);
        if (!mesh?.visible) continue;
        const model = CAR_MODELS[TRACKS[track].rivals[r.index]!.model];
        out.push(
          carHull({ x: mesh.position.x, z: mesh.position.z, rotY: mesh.rotation.y }, model.length),
        );
      }
    return out;
  }

  /** Every frame: keys, rivals, lights and the readout. */
  /** What the crowd in the stands is watching: a race under way, one lining up, or nothing. */
  crowd(track: TrackId): 'racing' | 'waiting' | null {
    const phase = this.races.get(track)?.view.phase;
    if (!phase) return null;
    return phase === 'racing' || phase === 'countdown' ? 'racing' : 'waiting';
  }

  frame(input: { wasPressed(code: string): boolean }): void {
    const now = performance.now();
    this.moveRivals(now);
    this.lights(now);
    const car = this.host.driving();
    const mine = this.mine();
    if (mine && car) {
      if (
        (mine.race.view.phase === 'gathering' || mine.race.view.phase === 'countdown') &&
        input.wasPressed('Escape')
      )
        this.host.send({ type: 'leaveRace' });
      return this.showRacing(mine.track, mine.race, mine.me, car, now);
    }
    // Results of a race we were in (or are watching from close by).
    const done = [...this.races.entries()].find(([, r]) => r.view.phase === 'done');
    if (
      done &&
      (done[1].view.racers.some((r) => r.id === this.host.me()) || this.atSpeedway(car))
    ) {
      this.big.hidden = true;
      return this.showResults(done[0], done[1].view);
    }
    this.big.hidden = true;
    // At a start line: offer a race.
    const near =
      car &&
      TRACK_IDS.find((t) => {
        const start = TRACKS[t].line[0]!;
        return Math.hypot(car.x - start.x, car.z - start.z) <= RACE_JOIN_RANGE;
      });
    if (near) {
      const race = this.races.get(near);
      const open = !race || race.view.phase === 'gathering';
      this.hud.hidden = false;
      const t = TRACKS[near];
      this.hud.replaceChildren(
        h('strong', {}, `🏁 ${t.name}`),
        h(
          'span',
          {},
          open
            ? race
              ? `A race is lining up: press R to join it (${t.entry})`
              : `Press R to race (${t.laps} laps) · ${t.entry} to enter`
            : 'A race is on: wait for the next one',
        ),
        h('span', { className: 'race-prizes' }, prizeLine(near)),
      );
      if (open && input.wasPressed('KeyR')) this.host.send({ type: 'joinRace', track: near });
      return;
    }
    this.hud.hidden = true;
  }

  private atSpeedway(car: { x: number; z: number } | null): boolean {
    return car !== null && car.x > 44 && car.z > 80;
  }

  private moveRivals(now: number): void {
    for (const [track, race] of this.races) {
      const t = TRACKS[track];
      const seconds = Math.max(0, (now - race.greenAt) / 1000);
      for (const r of race.view.rivals) {
        const mesh = this.rivals.get(`${track}:${r.index}`);
        if (!mesh) continue;
        const rival = t.rivals[r.index]!;
        // Off the track a couple of seconds after they finish, out of everyone's way.
        const pace = race.view.pace ?? 1;
        mesh.visible = seconds < rivalFinish(t, rival, r.slot, pace) + 2;
        const p = rivalPose(t, rival, r.slot, seconds, pace);
        setOnGround(mesh, p.x, p.z, p.rotY);
      }
    }
  }

  private lights(now: number): void {
    for (const [track, race] of this.races) {
      const clock = now - race.greenAt;
      if (race.view.phase === 'gathering') this.speedway?.setLights(track, 0);
      else if (clock < 0)
        this.speedway?.setLights(track, Math.min(3, Math.floor((clock + 3000) / 1000) + 1));
      else this.speedway?.setLights(track, clock < 4000 ? 'green' : 0);
    }
  }

  private showRacing(
    track: TrackId,
    race: LocalRace,
    me: RaceView['racers'][number],
    car: { x: number; z: number },
    now: number,
  ): void {
    const t = TRACKS[track];
    const { view } = race;
    const clock = now - race.greenAt;
    this.hud.hidden = false;
    if (view.phase === 'gathering') {
      const left = Math.max(0, Math.ceil((race.gatherEnds - now) / 1000));
      this.big.hidden = true;
      this.hud.replaceChildren(
        h('strong', {}, `🏁 ${t.name}: on the grid`),
        h('span', {}, `Starting in ${left}s: others can pull up and join · Esc to pull out`),
      );
      return;
    }
    // The countdown: 3, 2, 1, GO!
    if (clock < 1200) {
      const n = clock < 0 ? Math.ceil(-clock / 1000) : 0;
      if (n !== race.beeped) {
        race.beeped = n;
        sound.play(n > 0 ? 'countdown' : 'go');
      }
      this.big.hidden = false;
      this.big.textContent = n > 0 ? String(n) : 'GO!';
      this.big.classList.toggle('go', n === 0);
    } else this.big.hidden = true;
    if (me.finishMs !== null) {
      const won = me.prize ? ` · won ${me.prize}!` : '';
      this.hud.replaceChildren(
        h('strong', {}, `🏁 Finished in ${formatRaceTime(me.finishMs)}`),
        h(
          'span',
          {},
          me.place
            ? `${ordinal(me.place)} place${won}`
            : `Place ${this.placeOf(track, race, me, car, now)}`,
        ),
        h('span', {}, 'Waiting for the others…'),
      );
      if (me.prize && !race.paidSound) {
        race.paidSound = true;
        sound.play('win');
      }
      return;
    }
    const lap = Math.min(view.laps, me.lap + 1);
    this.hud.replaceChildren(
      h('strong', {}, `Lap ${lap}/${view.laps}`),
      h('span', { className: 'race-time' }, formatRaceTime(Math.max(0, clock))),
      h('span', {}, `Place ${this.placeOf(track, race, me, car, now)}`),
    );
  }

  /** Where we are in the race, as "2nd of 5". */
  private placeOf(
    track: TrackId,
    race: LocalRace,
    me: RaceView['racers'][number],
    car: { x: number; z: number },
    now: number,
  ): string {
    const t = TRACKS[track];
    const L = t.length;
    const seconds = Math.max(0, (now - race.greenAt) / 1000);
    // How far round, in meters: finished racers are ahead of everyone still going (by time).
    const score = (finishMs: number | null, progress: number) =>
      finishMs !== null ? 1e9 - finishMs : progress;
    const along = locateOnTrack(t, car.x, car.z).along;
    const mine = score(
      me.finishMs,
      me.lap * L + (me.checkpoint === 0 && along > L / 2 ? along - L : along),
    );
    const others = [
      ...race.view.racers
        .filter((r) => r.id !== me.id && !r.out)
        .map((r) => score(r.finishMs, r.lap * L + (r.checkpoint * L) / 4)),
      ...race.view.rivals.map((r) => {
        const rival = t.rivals[r.index]!;
        const pace = race.view.pace ?? 1;
        const end = rivalFinish(t, rival, r.slot, pace);
        return seconds >= end ? 1e9 - end * 1000 : rivalProgress(t, rival, r.slot, seconds, pace);
      }),
    ];
    const place = 1 + others.filter((o) => o > mine).length;
    return `${ordinal(place)} of ${others.length + 1}`;
  }

  private showResults(track: TrackId, view: RaceView): void {
    const t = TRACKS[track];
    const rows = [
      ...view.racers.map((r) => ({
        name: r.name,
        ms: r.finishMs,
        you: r.id === this.host.me(),
        prize: r.prize ?? 0,
      })),
      ...view.rivals.map((r) => ({
        name: `${t.rivals[r.index]!.name} 🤖`,
        ms: rivalFinish(t, t.rivals[r.index]!, r.slot, view.pace ?? 1) * 1000,
        you: false,
        prize: 0,
      })),
    ].sort((a, b) => (a.ms ?? Infinity) - (b.ms ?? Infinity));
    this.hud.hidden = false;
    this.hud.replaceChildren(
      h('strong', {}, `🏁 ${t.name}: results`),
      h(
        'ol',
        { className: 'race-results' },
        ...rows.map((r) =>
          h(
            'li',
            { className: r.you ? 'you' : '' },
            h('span', {}, r.name),
            h(
              'span',
              {},
              (r.ms === null ? 'DNF' : formatRaceTime(r.ms)) + (r.prize ? ` · +${r.prize}` : ''),
            ),
          ),
        ),
      ),
    );
  }

  /** Left the lobby: forget every race. */
  reset(): void {
    for (const t of TRACK_IDS) this.onRace(t, null);
    this.hud.hidden = true;
    this.big.hidden = true;
  }
}
