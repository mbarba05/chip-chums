/**
 * Racing at Chip Speedway, on this side: the "press R to race" hint at a
 * start line, the countdown with its start lights, the lap/time/position
 * readout, the results, and the computer's rival cars (the server drives them:
 * they're drawn a little ahead of where it last said, to make up for the wait).
 *
 * The server keeps the race; this only shows it. Race clocks arrive as "ms
 * since the green light when this was sent", and are turned into local
 * times on arrival.
 */
import {
  CAR_MODELS,
  CUP_ENTRY,
  CUP_PRIZES,
  CUP_ROUNDS,
  RACE_JOIN_RANGE,
  TRACKS,
  TRACK_IDS,
  createRng,
  raceTrack,
  locateOnTrack,
  lookFor,
  gridAlong,
  racerPose,
  spinAngle,
  SPIN_SECONDS,
  type MovingCar,
  type RacerMove,
  type ClientMessage,
  type CarModelId,
  type CupView,
  type RaceView,
  type TrackId,
} from '@chip-chums/shared';
import type * as THREE from 'three';
import { sound } from '../audio/sound';
import { setOnGround } from './onGround';
import { TrialClient } from './trialClient';
import { h } from '../ui/dom';
import { buildCharacter } from '../characters/character';
import { buildCarMesh, wheelFor } from '../world/carFleet';
import { dressCar, type CarDress } from '../world/realCars';
import { formatRaceTime, type SpeedwayScene } from '../world/speedway';

export interface RaceClientHost {
  send(message: ClientMessage): void;
  /** Our player id. */
  me(): string | null;
  /** The car we're driving, and where it is (null on foot). */
  driving(): { carId: string; x: number; z: number; rotY: number } | null;
  /** What kind of car it is. */
  model(): CarModelId;
  /** Tires sliding: a puff of smoke off them. */
  smoke(x: number, y: number, z: number, strength: number): void;
}

/** A rival's car: where it's drawn, and what the server last said of it. */
interface RivalCar {
  mesh: THREE.Group;
  shown: RacerMove;
  told: RacerMove;
  toldAt: number;
  /** When it began to spin (performance.now()), if it is. */
  spunAt: number | null;
  turn: 1 | -1;
  puffAt: number;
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
function prizeLine(prizes: readonly number[]): string {
  const [first, second, third] = prizes;
  return `🥇 ${first} · 🥈 ${second} · 🥉 ${third}`;
}

export class RaceClient {
  private readonly races = new Map<TrackId, LocalRace>();
  private readonly rivals = new Map<string, RivalCar>();
  private lastFrame = 0;
  /** The place we were in, to notice it changing. */
  private place = 0;
  private tint = { tint: '', until: 0 };
  private readonly dresses = new Map<THREE.Object3D, CarDress>();
  private real = false;
  readonly trials: TrialClient;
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
    this.trials = new TrialClient(scene);
  }

  /** A track's board of best times. */
  onRecords(track: TrackId, records: Array<{ name: string; ms: number }>): void {
    this.speedway?.setRecords(track, records);
  }

  /** A race started, moved on or ended. */
  onRace(track: TrackId, view: RaceView | null): void {
    if (!view) {
      this.races.delete(track);
      for (const [key, { mesh }] of this.rivals)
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
        const rival = raceTrack(track, !!view.cup).rivals[r.index]!;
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
          driver.drive(wheelFor(parts));
          driver.root.scale.setScalar(parts.seatScale);
          mesh.add(driver.root);
        }
        this.scene.add(mesh);
        const start: RacerMove = {
          index: r.index,
          dist: gridAlong(r.slot),
          off: r.slot % 2 ? TRACKS[track].gridLane : -TRACKS[track].gridLane,
          drift: 0,
          speed: 0,
        };
        this.rivals.set(key, {
          mesh,
          shown: { ...start },
          told: start,
          toldAt: now,
          spunAt: null,
          turn: 1,
          puffAt: 0,
        });
      });
  }

  /** The server's word on where a track's rivals are. */
  onMoves(track: TrackId, racers: RacerMove[]): void {
    const now = performance.now();
    for (const told of racers) {
      const car = this.rivals.get(`${track}:${told.index}`);
      if (!car) continue;
      if (told.slip && told.slip !== car.told.slip && car.mesh.visible) {
        if (told.slip === 'spin') {
          car.spunAt = now;
          car.turn = told.turn ?? 1;
        }
        if (told.slip !== 'wobble')
          sound.play('skid', { at: { x: car.mesh.position.x, z: car.mesh.position.z, level: 0 } });
      }
      car.told = told;
      car.toldAt = now;
    }
  }

  /** Switch the rivals' cars to the realistic look, or back. */
  setReal(on: boolean): void {
    if (on === this.real) return;
    this.real = on;
    for (const d of this.dresses.values()) d.show(on);
  }

  /** The race we're in (not out of, and not over), if any. */
  private mine(): { track: TrackId; race: LocalRace; me: RaceView['racers'][number] } | null {
    const id = this.host.me();
    for (const [track, race] of this.races) {
      if (race.view.phase === 'done') continue;
      const me = race.view.racers.find((r) => r.id === id && !r.out);
      if (me) return { track, race, me };
    }
    return null;
  }

  /** The rivals' cars on the road, to run into (see bumpCars). */
  cars(): Array<MovingCar & { target: { track: TrackId; index: number } }> {
    const out = [];
    for (const [track, race] of this.races)
      for (const r of race.view.rivals) {
        const car = this.rivals.get(`${track}:${r.index}`);
        if (!car?.mesh.visible) continue;
        out.push({
          target: { track, index: r.index },
          x: car.mesh.position.x,
          z: car.mesh.position.z,
          rotY: car.mesh.rotation.y,
          speed: car.shown.speed,
          length: CAR_MODELS[raceTrack(track, !!race.view.cup).rivals[r.index]!.model].length,
          y: car.mesh.position.y,
        });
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
    if (this.trials.on && car) {
      this.big.hidden = true;
      if (input.wasPressed('Escape')) this.host.send({ type: 'leaveRace' });
      return this.trials.frame(car, this.host.model(), this.hud, now);
    }
    // Results of a race we were in (or are watching from close by).
    const done = [...this.races.entries()].find(([, r]) => r.view.phase === 'done');
    if (
      done &&
      (done[1].view.racers.some((r) => r.id === this.host.me()) || this.atSpeedway(car))
    ) {
      this.big.hidden = true;
      this.payday(
        done[1],
        done[1].view.racers.find((r) => r.id === this.host.me()),
      );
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
      const open = (!race || race.view.phase === 'gathering') && !this.cupHas(near);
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
            : this.cupHas(near)
              ? 'The Chip Cup has this track for now'
              : 'A race is on: wait for the next one',
        ),
        h('span', { className: 'race-prizes' }, prizeLine(t.prizes)),
        ...(race ? [] : [this.trials.offer(near)]),
        ...this.cupOffer(),
      );
      if (!race && input.wasPressed('KeyT')) this.host.send({ type: 'joinTrial', track: near });
      if (open && input.wasPressed('KeyR')) this.host.send({ type: 'joinRace', track: near });
      if (this.cupOpen() && input.wasPressed('KeyC')) this.host.send({ type: 'joinCup' });
      return;
    }
    this.hud.hidden = true;
  }

  private atSpeedway(car: { x: number; z: number } | null): boolean {
    return car !== null && car.x > 44 && car.z > 80;
  }

  private moveRivals(now: number): void {
    const dt = Math.min(0.1, (now - this.lastFrame) / 1000);
    this.lastFrame = now;
    for (const [track, race] of this.races) {
      const t = TRACKS[track];
      for (const r of race.view.rivals) {
        const car = this.rivals.get(`${track}:${r.index}`);
        if (!car) continue;
        const { mesh, shown, told } = car;
        // Off the track a couple of seconds after they finish, out of everyone's way.
        mesh.visible = r.finishMs === null || now - race.greenAt < r.finishMs + 2000;
        // Roll on at the speed they were going, eased toward where the server has them by now.
        const late = Math.min(0.4, (now - car.toldAt) / 1000);
        const ease = 1 - Math.exp(-8 * dt);
        shown.speed += (told.speed - shown.speed) * ease;
        shown.drift += (told.drift - shown.drift) * ease;
        shown.dist += shown.speed * dt;
        shown.dist += (told.dist + told.speed * late - shown.dist) * ease;
        shown.off += (told.off + told.drift * late - shown.off) * ease;
        const p = racerPose(t, shown);
        if (car.spunAt !== null) {
          const spinning = (now - car.spunAt) / 1000;
          if (spinning >= SPIN_SECONDS) car.spunAt = null;
          else p.rotY += spinAngle(spinning, car.turn);
        }
        setOnGround(mesh, p.x, p.z, p.rotY, dt);
        if (told.slip && told.slip !== 'wobble' && mesh.visible && now > car.puffAt) {
          car.puffAt = now + 220;
          this.host.smoke(
            p.x - Math.sin(p.rotY) * 1.6,
            mesh.position.y + 0.3,
            p.z - Math.cos(p.rotY) * 1.6,
            0,
          );
        }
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
    car: { x: number; z: number; rotY: number },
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
        h(
          'strong',
          {},
          `🏁 ${view.cup ? `Chip Cup, race ${view.cup.round + 1} of ${CUP_ROUNDS.length}: ` : ''}${t.name}${view.cup ? '' : ': on the grid'}`,
        ),
        h(
          'span',
          {},
          `Starting in ${left}s${view.cup?.round ? '' : ': others can pull up and join'} · Esc to ${
            view.cup?.round ? 'drop out of the cup' : 'pull out'
          }`,
        ),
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
        h('span', {}, me.place ? `${ordinal(me.place)} place${won}` : 'Over the line!'),
        h(
          'span',
          {},
          view.cup ? 'Waiting for the others… stay in your car' : 'Waiting for the others…',
        ),
      );
      this.payday(race, me);
      return;
    }
    const lap = Math.min(view.laps, me.lap + 1);
    const { place, of } = this.placeOf(track, race, me, car);
    if (clock < 1500) this.place = place;
    if (place !== this.place) {
      // Up a place flashes green, down one red.
      const tint = place < this.place ? 'up' : 'down';
      this.place = place;
      this.tint = { tint, until: now + 1200 };
    }
    const tint = now < this.tint.until ? this.tint.tint : '';
    this.hud.replaceChildren(
      ...(view.cup ? [h('span', {}, `🏆 Race ${view.cup.round + 1}/${CUP_ROUNDS.length}`)] : []),
      h('strong', {}, `Lap ${lap}/${view.laps}`),
      h('span', { className: 'race-time' }, formatRaceTime(Math.max(0, clock))),
      h('span', { className: `race-place ${tint}` }, `${ordinal(place)} of ${of}`),
    );
  }

  /** Where we are in the race, as "2nd of 5". */
  private placeOf(
    track: TrackId,
    race: LocalRace,
    me: RaceView['racers'][number],
    car: { x: number; z: number; rotY: number },
  ): { place: number; of: number } {
    const t = TRACKS[track];
    const L = t.length;
    // How far round, in meters: finished racers are ahead of everyone still going (by time).
    const score = (finishMs: number | null, progress: number) =>
      finishMs !== null ? 1e9 - finishMs : progress;
    const along = locateOnTrack(t, car.x, car.z, car.rotY).along;
    const mine = score(
      me.finishMs,
      me.lap * L + (me.checkpoint === 0 && along > L / 2 ? along - L : along),
    );
    const others = [
      ...race.view.racers
        .filter((r) => r.id !== me.id && !r.out)
        .map((r) => score(r.finishMs, r.lap * L + (r.checkpoint * L) / 4)),
      ...race.view.rivals.map((r) =>
        score(r.finishMs, this.rivals.get(`${track}:${r.index}`)?.shown.dist ?? 0),
      ),
    ];
    const place = 1 + others.filter((o) => o > mine).length;
    return { place, of: others.length + 1 };
  }

  /** On the podium: a fanfare, once. */
  private payday(race: LocalRace, me: RaceView['racers'][number] | undefined): void {
    const cupPrize = race.view.cup?.table.find((e) => e.id === this.host.me())?.prize;
    if (!(me?.prize || cupPrize) || race.paidSound) return;
    race.paidSound = true;
    sound.play('win');
  }

  private showResults(track: TrackId, view: RaceView): void {
    if (view.cup) return this.showCup(view.cup, track);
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
        ms: r.finishMs,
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

  /** The cup that's on: which race it's at, and whether it's still lining up for the first. */
  private cup(): { view: RaceView; cup: CupView } | null {
    for (const { view } of this.races.values()) if (view.cup) return { view, cup: view.cup };
    return null;
  }

  /** Is the cup on this track, or on its way there? */
  private cupHas(track: TrackId): boolean {
    const on = this.cup();
    return !!on && !on.cup.over && CUP_ROUNDS.indexOf(track) >= on.cup.round;
  }

  /** Can you enter the cup just now? */
  private cupOpen(): boolean {
    const on = this.cup();
    if (on) return on.cup.round === 0 && on.view.phase === 'gathering';
    return !this.races.has(CUP_ROUNDS[0]!);
  }

  private cupOffer(): HTMLElement[] {
    const on = this.cup();
    const text = this.cupOpen()
      ? `🏆 ${on ? 'The Chip Cup is lining up: press C to join it' : `Press C for the Chip Cup (all ${CUP_ROUNDS.length} tracks)`} · ${CUP_ENTRY} to enter`
      : on
        ? '🏆 A Chip Cup is under way'
        : `🏆 The Chip Cup starts at ${TRACKS[CUP_ROUNDS[0]!].name}, once the race there is over`;
    return [
      h('span', { className: 'cup-offer' }, text),
      h(
        'span',
        { className: 'race-prizes' },
        `${prizeLine(CUP_PRIZES)} · the winner gets a trophy`,
      ),
    ];
  }

  /** Between the cup's races: the table so far, and what's next. */
  private showCup(cup: CupView, track: TrackId): void {
    const you = cup.table.findIndex((e) => e.id === this.host.me());
    const next = CUP_ROUNDS[cup.round + 1];
    const mine = cup.table[you];
    const foot = cup.over
      ? you === 0
        ? '🏆 You won the Chip Cup! There’s a trophy for you in your home’s furniture catalogue.'
        : mine?.prize
          ? `You came ${ordinal(you + 1)}: won ${mine.prize}!`
          : mine
            ? `You came ${ordinal(you + 1)}`
            : ''
      : next
        ? `Next: ${TRACKS[next].name}${mine ? ', in a moment · stay in your car, you’ll be taken there' : ''}`
        : '';
    this.hud.hidden = false;
    this.hud.replaceChildren(
      h(
        'strong',
        {},
        cup.over
          ? '🏆 Chip Cup: final table'
          : `🏆 Chip Cup after race ${cup.round + 1} of ${CUP_ROUNDS.length} (${TRACKS[track].name})`,
      ),
      h(
        'ol',
        { className: 'race-results' },
        ...cup.table.map((e) =>
          h(
            'li',
            { className: e.id !== null && e.id === this.host.me() ? 'you' : '' },
            h('span', {}, e.rival === null ? e.name : `${e.name} 🤖`),
            h(
              'span',
              {},
              `${e.places.map((p) => (p === null ? '–' : ordinal(p))).join(' ')} · ${e.points} pts${
                e.prize ? ` · +${e.prize}` : ''
              }`,
            ),
          ),
        ),
      ),
      h('span', {}, foot),
    );
  }

  /** Left the lobby: forget every race. */
  reset(): void {
    this.trials.reset();
    for (const t of TRACK_IDS) this.onRace(t, null);
    this.hud.hidden = true;
    this.big.hidden = true;
  }
}
