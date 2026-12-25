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
  type ErrorCode,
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

interface Race {
  track: TrackId;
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
  /** One of the rivals knocked this player's car into a spin. */
  spun(playerId: string, turn: 1 | -1, by: string): void;
  /** Write a cash change to the account's ledger. */
  log(session: Session, kind: LedgerKind, cashDelta: number): void;
  /** Save a finishing time (kept only if it's this racer's best on the track). */
  recordTime(session: Session, track: TrackId, ms: number): void;
  /** A track's board: its fastest racers, one best time each. */
  bests(track: TrackId, limit: number): Array<{ name: string; ms: number }>;
}

/** How long the results stay up after a race. */
const RESULTS_MS = 15000;
/** How many best times a track's board shows. */
const BOARD_SIZE = 5;
/** How far apart two cars' middles can be when one hits the other (m): touching, and some lag. */
export const BUMP_REACH = 9;
/** The rivals are driven in steps of this (ms), however often we tick. */
const STEP_MS = 1000 / 30;
/** A player's car that's been this long without moving (ms) is standing still. */
const STILL_MS = 400;

export class Raceway {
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
    let race = this.races.get(track);
    if (race && race.phase !== 'gathering')
      return this.host.fail(session, 'illegal_action', 'A race is on: wait for the next one');
    const now = this.host.now();
    if (!race) {
      race = {
        track,
        phase: 'gathering',
        gatherUntil: now + RACE_GATHER_MS,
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
    }
    const taken = new Set(race.racers.filter((r) => !r.out).map((r) => r.slot));
    const slot = [...Array(MAX_RACERS).keys()].find((s) => !taken.has(s));
    if (slot === undefined) return this.host.fail(session, 'illegal_action', 'The grid’s full');
    const { account } = session;
    if (account.cash < t.entry)
      return this.host.fail(
        session,
        'insufficient_chips',
        `${t.name} costs ${t.entry} cash to enter`,
      );
    if (!this.host.place(session, t.grid[slot]!))
      return this.host.fail(session, 'illegal_action', 'Something’s parked on the grid');
    account.cash -= t.entry;
    this.host.log(session, 'race', -t.entry);
    race.racers.push({
      id: session.id,
      name: session.name ?? 'Racer',
      carId: car.id,
      car: tunedModel(car),
      slot,
      lap: 0,
      checkpoint: 0,
      finishMs: null,
      out: false,
      paid: t.entry,
      place: null,
      prize: 0,
      seen: null,
    });
    // A full grid doesn't wait.
    if (race.racers.filter((r) => !r.out).length >= MAX_RACERS) this.countdown(race, now);
    this.publish(race);
  }

  /** Out of the race: pulled out, left the car, or left the speedway. */
  leave(session: Session): void {
    const mine = this.raceOf(session);
    if (!mine) return;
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
    const mine = this.raceOf(session);
    if (!mine || mine.race.phase !== 'racing' || mine.racer.finishMs !== null) return;
    const { race, racer } = mine;
    if (
      car.x < SPEEDWAY.minX ||
      car.x > SPEEDWAY.maxX ||
      car.z < SPEEDWAY.minZ ||
      car.z > SPEEDWAY.maxZ
    )
      return this.leave(session);
    const t = TRACKS[race.track];
    const here = locateOnTrack(t, car.x, car.z);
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
    racer.prize = racePrize(TRACKS[race.track], racer.place);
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
    const t = TRACKS[race.track];
    const live = race.racers.filter((r) => !r.out);
    const used = Math.max(...live.map((r) => r.slot)) + 1;
    race.pace = Math.max(...live.map((r) => racePace(t, r.car)));
    race.rivals = lineUp(
      t,
      t.rivals
        .map((_, index) => ({ index, slot: used + index }))
        .filter((r) => r.slot < t.grid.length),
      race.random,
    );
  }

  /** Drive the rivals on, up to now. */
  private driveRivals(race: Race, now: number): void {
    if (race.phase !== 'racing' && race.phase !== 'done') return;
    const t = TRACKS[race.track];
    const upTo = now - race.greenAt;
    const players = race.racers.flatMap((r) =>
      r.out || !r.seen
        ? []
        : [{ ...r.seen, id: r.id, speed: now - r.seen.at > STILL_MS ? 0 : r.seen.speed }],
    );
    while (race.drivenTo + STEP_MS <= upTo) {
      race.drivenTo += STEP_MS;
      const hits = stepRacers(
        t,
        race.rivals,
        players,
        race.pace,
        race.drivenTo / 1000,
        STEP_MS / 1000,
        race.random,
      );
      for (const h of hits) this.host.spun(h.id, h.turn, t.rivals[h.racer]!.name);
    }
  }

  /** A player caught a rival by the corner. Their name, if it spun them. */
  knock(session: Session, car: Pose, track: TrackId, index: number, turn: 1 | -1): string | null {
    const race = this.races.get(track);
    const r = race?.rivals.find((o) => o.index === index);
    if (!race || !r || race.phase !== 'racing') return null;
    const t = TRACKS[track];
    const at = racerPose(t, r);
    if (Math.hypot(at.x - car.x, at.z - car.z) > BUMP_REACH) return null;
    if (!knockRacer(r, turn, race.drivenTo / 1000, session.id)) return null;
    return t.rivals[index]!.name;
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
          r.finishMs ??= dueHome(TRACKS[race.track], r, race.pace, race.drivenTo / 1000);
        race.clearAt = now + RESULTS_MS;
        this.publish(race);
      } else if (race.phase === 'done' && now >= race.clearAt) {
        this.races.delete(race.track);
        this.host.broadcast({ type: 'race', track: race.track, race: null });
      }
    }
  }

  /** Every race going on, for someone who just arrived. */
  /** A track's board of best times. */
  records(track: TrackId): Array<{ name: string; ms: number }> {
    let board = this.boards.get(track);
    if (!board) this.boards.set(track, (board = this.host.bests(track, BOARD_SIZE)));
    return board.map((r) => ({ ...r }));
  }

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
    };
  }

  private publish(race: Race): void {
    const view = this.view(race);
    // JSON has no -Infinity: before the countdown the clock just isn't running.
    if (!Number.isFinite(view.clockMs)) view.clockMs = -RACE_COUNTDOWN_MS;
    this.host.broadcast({ type: 'race', track: race.track, race: view });
  }
}
