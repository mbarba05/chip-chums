/**
 * Races at Chip Speedway, one at a time per track, per lobby.
 *
 * Pull up near a track's start line in a car and ask to race: you're put on
 * the grid, and for a few seconds others can join. Then the computer's
 * rivals fill the empty slots, there's a countdown (cars are held on the grid
 * till the green light), and you race. The server counts your laps from the
 * poses you drive: each lap you must pass every checkpoint in order, on the
 * track, before the finish line counts. Leave your car or the speedway and
 * you're out.
 *
 * It costs the track's entry fee (back if you pull out before the countdown), and
 * the podium is paid the moment they cross the line: places count the rivals too.
 *
 * The Chip Cup is a race on each track in turn, for one entry fee. Everyone still in it is put
 * on the next track's grid after each race, with their points kept here, and it's paid at the end.
 *
 * The rivals are driven here too (shared racers.ts), a step at a time, with an eye on the
 * players' cars; everyone's told where they are on every tick.
 */
import {
  CHECKPOINT_REACH,
  MAX_RACERS,
  RACE_COUNTDOWN_MS,
  RACE_FINISH_GRACE_MS,
  RACE_GATHER_MS,
  RACE_JOIN_RANGE,
  CUP_BREAK_MS,
  CUP_ENTRY,
  CUP_GRID_MS,
  CUP_PRIZES,
  CUP_RIVALS,
  CUP_ROUNDS,
  cupOrder,
  cupPoints,
  raceTrack,
  SPEEDWAY,
  TRACKS,
  TRACK_IDS,
  createRng,
  dueHome,
  lineUp,
  locateOnTrack,
  offOnTrack,
  racePrize,
  tunedModel,
  racePace,
  knockRacer,
  racerPose,
  stepRacers,
  type CarModelId,
  type CupScore,
  type CupView,
  TrialClock,
  medalFor,
  trialGoals,
  type ErrorCode,
  type Medal,
  type RaceView,
  type RacerState,
  type ServerMessage,
  type TrackId,
} from '@chip-chums/shared';
import type { LedgerKind } from '../accounts/types';
import type { Session } from '../session';

interface Pose {
  x: number;
  z: number;
  rotY: number;
}

interface Racer {
  id: string;
  name: string;
  carId: string;
  /** How their car goes (the rivals are paced to the quickest). */
  car: { maxSpeed: number; accel: number };
  slot: number;
  lap: number;
  checkpoint: number;
  finishMs: number | null;
  out: boolean;
  /** The entry fee they paid (refunded if they pull out before the countdown). */
  paid: number;
  place: number | null;
  prize: number;
  /** Where they are on the track, for the rivals to see. */
  seen: { along: number; off: number; speed: number; x: number; z: number; at: number } | null;
}

/** Someone in the cup: a player, or one of its rivals. */
interface CupEntrant extends CupScore {
  name: string;
  id: string | null;
  rival: number | null;
  prize: number;
  /** Gone home. */
  out: boolean;
}
interface Cup {
  round: number;
  entrants: CupEntrant[];
  over: boolean;
}

interface Race {
  track: TrackId;
  /** The cup it's part of. */
  cup: Cup | null;
  phase: RaceView['phase'];
  /** When the grid closes (gathering), the lights go green, the race is called, and it's cleared away. */
  gatherUntil: number;
  greenAt: number;
  callAt: number;
  clearAt: number;
  racers: Racer[];
  rivals: RacerState[];
  pace: number;
  /** How far the rivals have been driven (ms since the green light), and their luck. */
  drivenTo: number;
  random: () => number;
}

export interface RaceHost {
  now(): number;
  broadcast(message: ServerMessage): void;
  fail(session: Session, code: ErrorCode, message: string): void;
  /** Put this player's car on a spot (and tell them). False if something's in the way. */
  place(session: Session, pose: Pose): boolean;
  /** A player in the lobby. */
  session(id: string): Session | undefined;
  /** Write a cash change to the account's ledger. */
  log(session: Session, kind: LedgerKind, cashDelta: number): void;
  /** Save a finishing time (kept only if it's this racer's best on the track). */
  recordTime(session: Session, track: TrackId, ms: number): void;
  /** A track's board: its fastest racers, one best time each. */
  bests(track: TrackId, limit: number): Array<{ name: string; ms: number }>;
}

/** How long the results stay up after a race. */
const RESULTS_MS = 15000;
/** How long to keep trying to put someone on the cup's next grid (ms). */
const GRID_TRIES_MS = 10_000;
const trackOf = (race: Race) => raceTrack(race.track, race.cup !== null);
/** How many best times a track's board shows. */
const BOARD_SIZE = 5;
/** How far apart two cars' middles can be when one hits the other (m): touching, and some lag. */
export const BUMP_REACH = 9;
/** The rivals are driven in steps of this (ms), however often we tick. */
const STEP_MS = 1000 / 30;
/** A player's car that's been this long without moving (ms) is standing still. */
const STILL_MS = 400;

const entrant = (name: string, id: string | null, rival: number | null): CupEntrant => ({
  name,
  id,
  rival,
  points: 0,
  places: [],
  prize: 0,
  out: false,
});

/** Someone out on their own against the clock. */
interface Trial {
  track: TrackId;
  clock: TrialClock;
  goals: [number, number, number];
}

export class Raceway {
  /** Time trials, by who's driving. They don't hold a track: a race there ends them. */
  private readonly trials = new Map<string, Trial>();
  private readonly races = new Map<TrackId, Race>();
  /** Each track's board, read from the accounts store the first time it's needed. */
  private readonly boards = new Map<TrackId, Array<{ name: string; ms: number }>>();

  constructor(private readonly host: RaceHost) {}

  /** The race this player is in. */
  private raceOf(session: Session): { race: Race; racer: Racer } | null {
    for (const race of this.races.values()) {
      const racer = race.racers.find((r) => r.id === session.id && !r.out);
      if (racer) return { race, racer };
    }
    return null;
  }

  join(session: Session, car: Pose & { id: string; model: CarModelId }, track: TrackId): void {
    const t = TRACKS[track];
    if (this.raceOf(session))
      return this.host.fail(session, 'illegal_action', 'You’re already racing');
    const start = t.line[0]!;
    if (Math.hypot(car.x - start.x, car.z - start.z) > RACE_JOIN_RANGE)
      return this.host.fail(session, 'too_far', `Drive up to the start line of ${t.name}`);
    const race = this.races.get(track);
    if (race && race.phase !== 'gathering')
      return this.host.fail(session, 'illegal_action', 'A race is on: wait for the next one');
    const cup = this.cup();
    if (race?.cup || (cup && CUP_ROUNDS.indexOf(track) > cup.round))
      return this.host.fail(session, 'illegal_action', 'The Chip Cup has this track: wait for it');
    this.enter(session, car, track, null, t.entry, t.name);
  }

  /** Start a time trial: no entry fee, no grid. The clock starts as you cross the line. */
  joinTrial(session: Session, car: Pose & { model: CarModelId }, track: TrackId): void {
    const t = TRACKS[track];
    if (this.raceOf(session))
      return this.host.fail(session, 'illegal_action', 'You’re already racing');
    const start = t.line[0]!;
    if (Math.hypot(car.x - start.x, car.z - start.z) > RACE_JOIN_RANGE)
      return this.host.fail(session, 'too_far', `Drive up to the start line of ${t.name}`);
    if (this.races.has(track))
      return this.host.fail(session, 'illegal_action', 'A race is on: wait till it’s over');
    const goals = trialGoals(track, tunedModel(car));
    this.trials.set(session.id, { track, clock: new TrialClock(t), goals });
    session.send({ type: 'trial', track, goals });
  }

  private endTrial(id: string, why?: string): void {
    if (!this.trials.delete(id)) return;
    this.host
      .session(id)
      ?.send({ type: 'trial', track: null, goals: [0, 0, 0], ...(why && { why }) });
  }

  /** Someone on a time trial moved: time their laps, and keep the best. */
  private timeTrial(session: Session, trial: Trial, car: Pose): void {
    const here = locateOnTrack(TRACKS[trial.track], car.x, car.z, car.rotY);
    const lap = trial.clock.step(here, this.host.now());
    if (lap === null) return;
    const ms = Math.round(lap);
    const medal = medalFor(ms, trial.goals);
    const { account } = session;
    const was = account.stats.trials?.[trial.track];
    const best = !was || ms < was.ms;
    if (best || medal > was.medal) {
      account.stats.trials = {
        ...account.stats.trials,
        [trial.track]: {
          ms: best ? ms : was.ms,
          medal: Math.max(medal, was?.medal ?? 0) as Medal,
        },
      };
      account.markDirty();
      session.send({ type: 'trialBests', bests: account.stats.trials });
    }
    session.send({ type: 'trialLap', track: trial.track, ms, medal, best });
  }

  /** The cup that's on, if there is one. */
  private cup(): Cup | null {
    for (const race of this.races.values()) if (race.cup) return race.cup;
    return null;
  }

  /** Enter the Chip Cup, from any track's start line: you're put on its first grid. */
  joinCup(session: Session, car: Pose & { id: string; model: CarModelId }): void {
    if (this.raceOf(session))
      return this.host.fail(session, 'illegal_action', 'You’re already racing');
    const near = TRACK_IDS.some((id) => {
      const start = TRACKS[id].line[0]!;
      return Math.hypot(car.x - start.x, car.z - start.z) <= RACE_JOIN_RANGE;
    });
    if (!near) return this.host.fail(session, 'too_far', 'Drive up to a start line first');
    const first = CUP_ROUNDS[0]!;
    const race = this.races.get(first);
    if ((race && !(race.cup && race.phase === 'gathering')) || (this.cup() && !race))
      return this.host.fail(
        session,
        'illegal_action',
        this.cup()
          ? 'The Chip Cup’s already under way: wait for the next one'
          : `A race is on at ${TRACKS[first].name}, where the cup starts: wait for it to finish`,
      );
    const cup = race?.cup ?? { round: 0, entrants: [], over: false };
    this.enter(session, car, first, cup, CUP_ENTRY, 'The Chip Cup');
  }

  /** Start gathering for a race. */
  private open(track: TrackId, cup: Cup | null, ms: number): Race {
    const now = this.host.now();
    const race: Race = {
      track,
      cup,
      phase: 'gathering',
      gatherUntil: now + ms,
      greenAt: 0,
      callAt: 0,
      clearAt: 0,
      racers: [],
      rivals: [],
      pace: 1,
      drivenTo: 0,
      random: createRng(`race:${track}:${now}`).next,
    };
    this.races.set(track, race);
    for (const [id, trial] of this.trials)
      if (trial.track === track) this.endTrial(id, 'A race is starting here: time trial over');
    return race;
  }

  private enter(
    session: Session,
    car: { id: string; model: CarModelId },
    track: TrackId,
    cup: Cup | null,
    entry: number,
    name: string,
  ): void {
    const t = TRACKS[track];
    const now = this.host.now();
    const lining = this.races.get(track);
    const taken = new Set(lining?.racers.filter((r) => !r.out).map((r) => r.slot));
    const slot = [...Array(MAX_RACERS).keys()].find((s) => !taken.has(s));
    if (slot === undefined) return this.host.fail(session, 'illegal_action', 'The grid’s full');
    const { account } = session;
    if (account.cash < entry)
      return this.host.fail(session, 'insufficient_chips', `${name} costs ${entry} cash to enter`);
    if (!this.host.place(session, t.grid[slot]!))
      return this.host.fail(session, 'illegal_action', 'Something’s parked on the grid');
    this.endTrial(session.id);
    account.cash -= entry;
    this.host.log(session, 'race', -entry);
    const race = lining ?? this.open(track, cup, RACE_GATHER_MS);
    this.lineUp(race, session, { carId: car.id, car: tunedModel(car) }, slot, entry);
    if (cup) {
      // (Pulled out and thought better of it: the same line in the table.)
      cup.entrants = cup.entrants.filter((e) => e.id !== session.id);
      cup.entrants.push(entrant(session.name ?? 'Racer', session.id, null));
    }
    // A full grid doesn't wait.
    if (race.racers.filter((r) => !r.out).length >= MAX_RACERS) this.countdown(race, now);
    this.publish(race);
  }

  private lineUp(
    race: Race,
    session: Session,
    { carId, car }: Pick<Racer, 'carId' | 'car'>,
    slot: number,
    paid: number,
  ): void {
    race.racers.push({
      id: session.id,
      name: session.name ?? 'Racer',
      carId,
      car,
      slot,
      lap: 0,
      checkpoint: 0,
      finishMs: null,
      out: false,
      paid,
      place: null,
      prize: 0,
      seen: null,
    });
  }

  /** Out of the race: pulled out, left the car, or left the speedway. */
  leave(session: Session): void {
    this.endTrial(session.id);
    // Out of the race is out of the cup, and that goes for between races too.
    const entered = this.cup()?.entrants.find((e) => e.id === session.id);
    if (entered) entered.out = true;
    const mine = this.raceOf(session);
    if (!mine) {
      if (entered) for (const race of this.races.values()) if (race.cup) this.publish(race);
      return;
    }
    mine.racer.out = true;
    const { race } = mine;
    // Pulled out before the countdown: your entry back.
    if (race.phase === 'gathering' && mine.racer.paid > 0) {
      session.account.cash += mine.racer.paid;
      this.host.log(session, 'race', mine.racer.paid);
      mine.racer.paid = 0;
    }
    // Nobody left on the grid before the start: no race.
    if (race.phase === 'gathering' && race.racers.every((r) => r.out)) {
      this.races.delete(race.track);
      this.host.broadcast({ type: 'race', track: race.track, race: null });
      return;
    }
    this.publish(race);
  }

  /** Where this car must stay for now (lined up, waiting for the green light), or null. */
  heldAt(session: Session): Pose | null {
    const mine = this.raceOf(session);
    if (!mine || (mine.race.phase !== 'gathering' && mine.race.phase !== 'countdown')) return null;
    return TRACKS[mine.race.track].grid[mine.racer.slot]!;
  }

  /** A racer's car moved: count checkpoints and laps. */
  moved(session: Session, car: Pose): void {
    const outside =
      car.x < SPEEDWAY.minX ||
      car.x > SPEEDWAY.maxX ||
      car.z < SPEEDWAY.minZ ||
      car.z > SPEEDWAY.maxZ;
    const trial = this.trials.get(session.id);
    if (trial) return outside ? this.endTrial(session.id) : this.timeTrial(session, trial, car);
    const mine = this.raceOf(session);
    if (!mine || mine.race.phase !== 'racing' || mine.racer.finishMs !== null) return;
    const { race, racer } = mine;
    if (outside) return this.leave(session);
    const t = TRACKS[race.track];
    const here = locateOnTrack(t, car.x, car.z, car.rotY);
    const { seen } = racer;
    const now = this.host.now();
    const took = seen ? (now - seen.at) / 1000 : 0;
    racer.seen = {
      along: here.along,
      off: offOnTrack(t, here.along, car.x, car.z),
      speed: seen
        ? took > 0.02
          ? Math.min(60, Math.hypot(car.x - seen.x, car.z - seen.z) / took)
          : seen.speed
        : 0,
      x: car.x,
      z: car.z,
      at: now,
    };
    if (here.off > t.width / 2 + 3) return;
    // The next thing to pass: the checkpoints in turn, then the finish line (at 0).
    const target = racer.checkpoint < t.checkpoints.length ? t.checkpoints[racer.checkpoint]! : 0;
    const d = Math.abs(here.along - target);
    if (Math.min(d, t.length - d) > CHECKPOINT_REACH) return;
    if (racer.checkpoint < t.checkpoints.length) {
      racer.checkpoint++;
    } else {
      racer.checkpoint = 0;
      racer.lap++;
      if (racer.lap >= t.laps) this.finish(race, racer, session);
    }
    this.publish(race);
  }

  private finish(race: Race, racer: Racer, session: Session): void {
    const now = this.host.now();
    const ms = now - race.greenAt;
    racer.finishMs = ms;
    this.driveRivals(race, now);
    // Your place: behind everyone (players and rivals) already home.
    const ahead =
      race.racers.filter((r) => r !== racer && r.finishMs !== null && r.finishMs <= ms).length +
      race.rivals.filter((r) => r.finishMs !== null && r.finishMs < ms).length;
    racer.place = ahead + 1;
    racer.prize = race.cup ? 0 : racePrize(TRACKS[race.track], racer.place);
    if (racer.prize > 0) {
      session.account.cash += racer.prize;
      this.host.log(session, 'race', racer.prize);
    }
    // Saved to the account: a better time replaces your old best, a slower one doesn't count.
    this.host.recordTime(session, race.track, ms);
    this.boards.set(race.track, this.host.bests(race.track, BOARD_SIZE));
    this.host.broadcast({
      type: 'raceRecords',
      track: race.track,
      records: this.records(race.track),
    });
    // The first one home starts the clock on everyone else.
    race.callAt = Math.min(race.callAt, now + RACE_FINISH_GRACE_MS);
  }

  private countdown(race: Race, now: number): void {
    race.phase = 'countdown';
    race.greenAt = now + RACE_COUNTDOWN_MS;
    race.callAt = Infinity;
    // Rivals take the slots behind the players.
    const t = trackOf(race);
    const { cup } = race;
    const live = race.racers.filter((r) => !r.out);
    const used = Math.max(...live.map((r) => r.slot)) + 1;
    race.pace = Math.max(...live.map((r) => racePace(t, r.car)));
    // As many as there's room for. In the cup, that's settled at the first race.
    if (cup && cup.round === 0)
      for (let i = 0; i < CUP_RIVALS.length && used + i < t.grid.length; i++)
        cup.entrants.push(entrant(CUP_RIVALS[i]!.name, null, i));
    const field = cup
      ? cup.entrants.flatMap((e) => (e.rival === null ? [] : [e.rival]))
      : t.rivals.map((_, index) => index);
    race.rivals = lineUp(
      t,
      field.map((index, i) => ({ index, slot: used + i })).filter((r) => r.slot < t.grid.length),
      race.random,
    );
  }

  /** Drive the rivals on, up to now. */
  private driveRivals(race: Race, now: number): void {
    if (race.phase !== 'racing' && race.phase !== 'done') return;
    const t = trackOf(race);
    const upTo = now - race.greenAt;
    const players = race.racers.flatMap((r) =>
      r.out || !r.seen ? [] : [{ ...r.seen, speed: now - r.seen.at > STILL_MS ? 0 : r.seen.speed }],
    );
    while (race.drivenTo + STEP_MS <= upTo) {
      race.drivenTo += STEP_MS;
      stepRacers(
        t,
        race.rivals,
        players,
        race.pace,
        race.drivenTo / 1000,
        STEP_MS / 1000,
        race.random,
      );
    }
  }

  /** A player caught a rival by the corner: if they were really there, it spins out. */
  knock(car: Pose, track: TrackId, index: number, turn: 1 | -1): void {
    const race = this.races.get(track);
    const r = race?.rivals.find((o) => o.index === index);
    if (!race || !r || race.phase !== 'racing') return;
    const at = racerPose(TRACKS[track], r);
    if (Math.hypot(at.x - car.x, at.z - car.z) > BUMP_REACH) return;
    knockRacer(r, turn, race.drivenTo / 1000);
  }

  private tellRivals(race: Race): void {
    const round = (n: number) => Math.round(n * 100) / 100;
    this.host.broadcast({
      type: 'racerMoves',
      track: race.track,
      racers: race.rivals.map((r) => ({
        index: r.index,
        dist: round(r.dist),
        off: round(r.off),
        drift: round(r.drift),
        speed: round(r.speed),
        ...(r.slip && { slip: r.slip }),
        ...(r.slip === 'spin' && { turn: r.turn }),
      })),
    });
  }

  tick(now: number): void {
    for (const race of [...this.races.values()]) {
      const live = race.racers.filter((r) => !r.out);
      const home = race.rivals.filter((r) => r.finishMs !== null).length;
      this.driveRivals(race, now);
      if (race.phase === 'racing' || race.phase === 'done') this.tellRivals(race);
      // Another rival's home: their time's in.
      if (race.rivals.filter((r) => r.finishMs !== null).length > home) this.publish(race);
      if (race.phase === 'gathering' && now >= race.gatherUntil) {
        this.countdown(race, now);
        this.publish(race);
      } else if (race.phase === 'countdown' && now >= race.greenAt) {
        race.phase = 'racing';
        this.publish(race);
      } else if (
        race.phase === 'racing' &&
        (now >= race.callAt || live.every((r) => r.finishMs !== null))
      ) {
        for (const r of live) if (r.finishMs === null) r.out = true;
        race.phase = 'done';
        // Whoever's still out there gets the time they were heading for.
        for (const r of race.rivals)
          r.finishMs ??= dueHome(trackOf(race), r, race.pace, race.drivenTo / 1000);
        race.clearAt = now + RESULTS_MS;
        if (race.cup) this.score(race, race.cup, now);
        this.publish(race);
      } else if (race.phase === 'done' && now >= race.clearAt) {
        if (race.cup && !race.cup.over) this.nextRound(race, race.cup, now);
        else this.clear(race);
      }
    }
  }

  private clear(race: Race): void {
    this.races.delete(race.track);
    this.host.broadcast({ type: 'race', track: race.track, race: null });
  }

  /** A cup race is over: points for everyone who finished, and prizes if it was the last. */
  private score(race: Race, cup: Cup, now: number): void {
    const home = [
      ...race.racers.map((r) => ({ id: r.id, rival: null, ms: r.finishMs })),
      ...race.rivals.map((r) => ({ id: null, rival: r.index, ms: r.finishMs })),
    ]
      .filter((r) => r.ms !== null)
      .sort((a, b) => a.ms! - b.ms!);
    for (const e of cup.entrants) {
      const at = home.findIndex((r) => r.id === e.id && r.rival === e.rival);
      const place = at < 0 ? null : at + 1;
      e.places.push(place);
      e.points += cupPoints(place);
    }
    race.clearAt = now + CUP_BREAK_MS;
    const nobody = !cup.entrants.some((e) => e.id !== null && !e.out);
    cup.over = nobody || cup.round >= CUP_ROUNDS.length - 1;
    if (!cup.over) return;
    race.clearAt = now + RESULTS_MS;
    if (nobody) return;
    this.standings(cup).forEach((e, i) => {
      const session = e.id === null ? undefined : this.host.session(e.id);
      if (!session) return;
      e.prize = CUP_PRIZES[i] ?? 0;
      const { account } = session;
      if (e.prize > 0) {
        account.cash += e.prize;
        this.host.log(session, 'race', e.prize);
      }
      if (i > 0) return;
      account.stats.cupsWon = (account.stats.cupsWon ?? 0) + 1;
      account.markDirty();
      session.send({ type: 'cupsWon', won: account.stats.cupsWon });
    });
  }

  /** On to the cup's next track, once it's clear: everyone still in it is put on the grid. */
  private nextRound(race: Race, cup: Cup, now: number): void {
    const track = CUP_ROUNDS[cup.round + 1]!;
    const { grid } = TRACKS[track];
    // Someone else's race is still finishing there: give it till that's done.
    if (this.races.has(track)) {
      race.clearAt = now;
      return;
    }
    const left = cup.entrants.filter((e) => e.id !== null && !e.out);
    const placed: Array<{ session: Session; racer: Racer; slot: number }> = [];
    for (const e of left) {
      const session = this.host.session(e.id!);
      const racer = race.racers.filter((r) => r.id === e.id).at(-1);
      const free = grid.map((_, i) => i).filter((i) => !placed.some((p) => p.slot === i));
      const slot = session && free.find((i) => this.host.place(session, grid[i]!));
      if (session && racer && slot !== undefined) placed.push({ session, racer, slot });
      // Nowhere to put them just now: try again in a moment, but not for ever.
      else if (now < race.clearAt + GRID_TRIES_MS) return;
      else e.out = true;
    }
    this.clear(race);
    if (!placed.length) return;
    cup.round++;
    const next = this.open(track, cup, CUP_GRID_MS);
    for (const { session, racer, slot } of placed) this.lineUp(next, session, racer, slot, 0);
    this.publish(next);
  }

  private standings(cup: Cup): CupEntrant[] {
    return cup.entrants.filter((e) => !e.out).sort(cupOrder);
  }

  private cupView(cup: Cup): CupView {
    return {
      round: cup.round,
      over: cup.over,
      table: this.standings(cup).map(({ name, id, rival, points, places, prize }) => ({
        name,
        id,
        rival,
        points,
        places: [...places],
        prize,
      })),
    };
  }

  /** A track's board of best times. */
  records(track: TrackId): Array<{ name: string; ms: number }> {
    let board = this.boards.get(track);
    if (!board) this.boards.set(track, (board = this.host.bests(track, BOARD_SIZE)));
    return board.map((r) => ({ ...r }));
  }

  /** Every race going on, for someone who just arrived. */
  views(): Array<{ track: TrackId; race: RaceView }> {
    return TRACK_IDS.flatMap((t) => {
      const race = this.races.get(t);
      return race ? [{ track: t, race: this.view(race) }] : [];
    });
  }

  private view(race: Race): RaceView {
    const now = this.host.now();
    return {
      track: race.track,
      phase: race.phase,
      clockMs: race.phase === 'gathering' ? -Infinity : now - race.greenAt,
      gatherMs: race.phase === 'gathering' ? race.gatherUntil - now : 0,
      laps: TRACKS[race.track].laps,
      racers: race.racers.map((r) => ({
        id: r.id,
        name: r.name,
        carId: r.carId,
        slot: r.slot,
        lap: r.lap,
        checkpoint: r.checkpoint,
        finishMs: r.finishMs,
        out: r.out,
        place: r.place,
        prize: r.prize,
      })),
      rivals: race.rivals.map((r) => ({
        index: r.index,
        slot: r.slot,
        finishMs: r.finishMs,
      })),
      pace: race.pace,
      records: this.records(race.track),
      ...(race.cup && { cup: this.cupView(race.cup) }),
    };
  }

  private publish(race: Race): void {
    const view = this.view(race);
    // JSON has no -Infinity: before the countdown the clock just isn't running.
    if (!Number.isFinite(view.clockMs)) view.clockMs = -RACE_COUNTDOWN_MS;
    this.host.broadcast({ type: 'race', track: race.track, race: view });
  }
}
