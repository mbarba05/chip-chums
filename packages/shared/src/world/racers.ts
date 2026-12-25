/**
 * The computer's racers, driven. The server steps them through a race (stepRacers) and
 * tells everyone where they are.
 *
 * Each has a schedule (speedway.ts's rivalDistance, set by the race's pace) that it chases,
 * so a race takes as long as it should. In between, they really race: slow for the bends
 * and take a line through them, pull out to pass, move over (once) to hold a place, and
 * now and then get it wrong. More often with somebody on their bumper.
 */
import { CAR_MODELS, carHull, hitsObstacle, onRoad } from './cars';
import {
  RIVAL_ACCEL,
  SURFACE_PACE,
  TRACKS,
  TRACK_IDS,
  gridAlong,
  rivalDistance,
  trackPoint,
  type RaceTrack,
  type TrackId,
} from './speedway';

/** Getting it wrong: too fast into a bend, a wobble, or right round in a circle. */
export type Slip = 'wide' | 'wobble' | 'spin';

export interface RacerState {
  /** Which of the track's rivals. */
  index: number;
  slot: number;
  /** Meters since the start line (negative on the grid); it goes on past a lap. */
  dist: number;
  /** Meters left of the center line, and how fast that's changing. */
  off: number;
  drift: number;
  /** Meters per second over the ground (round the inside of a bend, that gets them further). */
  speed: number;
  /** How good a day they're having: multiplies their speed. */
  form: number;
  slip: Slip | null;
  /** Race seconds: when the slip's over, when the next might come, and when they may block again. */
  slipEnds: number;
  nextSlip: number;
  nextBlock: number;
  /** Moving over to hold a place: to where, and until when. */
  block: { off: number; until: number } | null;
  /** Going by someone: which side, until when. */
  pass: { side: 1 | -1; until: number } | null;
  /** Which way they're spinning (+: left), and when they can next be spun. */
  turn: 1 | -1;
  safeUntil: number;
  /** Meters lost to being knocked about, that they won't make up. */
  lost: number;
  /** Who they'd like to get back at, and until when. */
  grudge: { id: string; until: number } | null;
  /** Race time over the line (ms), once home. */
  finishMs: number | null;
}

/** Someone else's car on the track (a player's), as the racers see it. */
export interface TrackCar {
  /** Whose it is, if they might be got back at. */
  id?: string;
  /** How far round (it needn't count laps). */
  along: number;
  off: number;
  speed: number;
}

/** How long each kind of slip lasts (s), and the share of speed they keep. */
const SLIPS: Record<Slip, { seconds: number; keep: number }> = {
  wide: { seconds: 1.3, keep: 0.8 },
  wobble: { seconds: 1.4, keep: 0.88 },
  spin: { seconds: 1.4, keep: 0.35 },
};
/** Seconds between slips, on average. */
const SLIP_EVERY = 28;
/** Two cars this close along the track, and across it, are touching. */
const CAR_LENGTH = 4.4;
const CAR_WIDTH = 2.3;

/** What a track asks of a driver at each half meter: how fast, and which line. */
interface Line {
  /** Share of their average speed. */
  pace: number[];
  /** Where the good line runs, from -1 (right edge) to 1 (left edge). */
  side: number[];
  /** How sharply it bends (+: left), 0 on a straight. */
  bend: number[];
}
const lines = new Map<TrackId, Line>();
/** How far off the center line a racer keeps, at most. */
const edgeOf = (track: RaceTrack) => track.width / 2 - 1.3;
/** Round a bend, this much of the center line's length, `off` to its left. */
const shorter = (off: number, bend: number) => Math.max(0.5, 1 - off * bend);

function lineOf(track: RaceTrack): Line {
  const known = lines.get(track.id);
  if (known) return known;
  const n = track.line.length;
  const turn = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
  /** Averaged over `from`..`to` meters round each point. */
  const spread = (of: number[], from: number, to: number) =>
    of.map((_, i) => {
      let sum = 0;
      for (let k = from * 2; k <= to * 2; k++) sum += of[(((i + k) % n) + n) % n]!;
      return sum / ((to - from) * 2 + 1);
    });
  const bend = spread(
    track.line.map(
      (_, i) =>
        turn(trackPoint(track, i / 2 - 2, 0).rotY, trackPoint(track, i / 2 + 2, 0).rotY) / 4,
    ),
    -3,
    3,
  );
  // Slow for what's coming; back on the power on the way out.
  const sharp = spread(bend.map(Math.abs), -2, 7);
  const raw = sharp.map((b) => 1.06 - 0.14 * Math.min(1, b / 0.1));
  // In at the bend, and out wide before it.
  const inside = spread(bend, -2, 4).map((b) => Math.max(-1, Math.min(1, b / 0.07)));
  const before = spread(bend, 10, 20).map((b) => Math.max(-1, Math.min(1, b / 0.07)));
  const side = inside.map((s, i) => 0.75 * s - 0.45 * before[i]! * (1 - Math.abs(s)));
  // Evened out so a lap of the line takes just as long as it would at a steady speed.
  const edge = edgeOf(track);
  const slowness = raw.reduce((sum, p, i) => sum + shorter(side[i]! * edge, bend[i]!) / p, 0) / n;
  const line: Line = { pace: raw.map((p) => p * slowness), side, bend };
  lines.set(track.id, line);
  return line;
}

const at = (track: RaceTrack, values: number[], dist: number) => {
  const n = track.line.length;
  return values[((Math.floor(dist * 2) % n) + n) % n]!;
};

/** How far ahead of `from` something is, the short way round. */
const gapTo = (track: RaceTrack, from: number, to: number) => {
  const L = track.length;
  return ((((to - from + L / 2) % L) + L) % L) - L / 2;
};

/** Line the racers up on the grid. `random` gives each its form for the day. */
export function lineUp(
  track: RaceTrack,
  slots: ReadonlyArray<{ index: number; slot: number }>,
  random: () => number,
): RacerState[] {
  const speeds = track.rivals.map((r) => r.speed * (0.91 + random() * 0.18));
  // However the day goes, the quickest is as quick as the track's quickest should be.
  const best = Math.max(...slots.map((s) => speeds[s.index]!), 1);
  const lead = Math.max(...track.rivals.map((r) => r.speed));
  return slots.map(({ index, slot }) => ({
    index,
    slot,
    dist: gridAlong(slot),
    off: slot % 2 ? track.gridLane : -track.gridLane,
    drift: 0,
    speed: 0,
    form: ((speeds[index]! / best) * lead) / track.rivals[index]!.speed,
    slip: null,
    slipEnds: 0,
    nextSlip: 4 + random() * SLIP_EVERY,
    nextBlock: 4 + random() * 6,
    block: null,
    pass: null,
    turn: 1,
    safeUntil: 0,
    lost: 0,
    grudge: null,
    finishMs: null,
  }));
}

/**
 * Move every racer on by `dt`, to `seconds` after the green light. Says who they knocked into
 * a spin on the way, getting their own back.
 */
export function stepRacers(
  track: RaceTrack,
  racers: RacerState[],
  players: readonly TrackCar[],
  pace: number,
  seconds: number,
  dt: number,
  random: () => number,
): Array<{ racer: number; id: string; turn: 1 | -1 }> {
  const hits: Array<{ racer: number; id: string; turn: 1 | -1 }> = [];
  if (seconds <= 0) return hits;
  const line = lineOf(track);
  const edge = edgeOf(track);
  // Where everyone was, so the order they're moved in doesn't matter.
  const before: TrackCar[] = racers.map((r) => ({ along: r.dist, off: r.off, speed: r.speed }));
  racers.forEach((r, me) => {
    const others = [...before.filter((_, i) => i !== me), ...players]
      .map((c) => ({ ...c, gap: gapTo(track, r.dist, c.along) }))
      .filter((c) => Math.abs(c.gap) < 30);
    const rival = track.rivals[r.index]!;
    const mine = { ...rival, speed: rival.speed * r.form };

    // How fast they'd like to go: the bend's speed, a bit more if they're behind schedule.
    const cruise = mine.speed * pace * SURFACE_PACE[track.surface];
    const due = gridAlong(r.slot) + rivalDistance(track, mine, seconds, pace) - r.lost;
    const chase = 1 + Math.max(-0.05, Math.min(0.17, (due - r.dist) / 35));
    let want = cruise * at(track, line.pace, r.dist) * chase;

    // Somebody on their bumper makes a mistake likelier.
    const chased = others.some((c) => c.gap < 0 && c.gap > -9);
    if (r.slip && seconds >= r.slipEnds) r.slip = null;
    if (chased) r.nextSlip -= dt * 1.5;
    if (!r.slip && seconds >= r.nextSlip && r.finishMs === null) {
      const bending = Math.abs(at(track, line.bend, r.dist + 4)) > 0.04;
      // No spinning right in front of somebody: there'd be no missing them.
      const clear = !others.some((c) => c.gap < 0 && c.gap > -16);
      r.slip = clear && random() < 0.2 ? 'spin' : bending ? 'wide' : 'wobble';
      r.turn = random() < 0.5 ? 1 : -1;
      r.slipEnds = seconds + SLIPS[r.slip].seconds;
      r.nextSlip = r.slipEnds + SLIP_EVERY * (0.4 + random() * 1.2);
      r.pass = r.block = null;
    }
    if (r.slip) want *= SLIPS[r.slip].keep;

    // Which bit of road they'd like: the line, leaning to their own side of it.
    let to = Math.max(
      -edge,
      Math.min(edge, at(track, line.side, r.dist + 3) * edge + rival.lane * 0.3),
    );

    // Somebody who spun them out, just ahead: they'd rather have them than the place.
    if (r.grudge && (seconds >= r.grudge.until || r.finishMs !== null)) r.grudge = null;
    const foe =
      r.grudge && !r.slip
        ? others.find((c) => c.id === r.grudge!.id && c.gap > 0.5 && c.gap < 16 && c.speed > 6)
        : undefined;

    // Somebody slower ahead: pull out and go by.
    const ahead = others
      .filter(
        (c) =>
          c !== foe &&
          c.gap > 0 &&
          c.gap < 6 + r.speed * 0.45 + Math.max(0, r.speed - c.speed) * 0.6 &&
          Math.abs(c.off - r.off) < CAR_WIDTH,
      )
      .sort((a, b) => a.gap - b.gap)[0];
    if (r.pass && seconds >= r.pass.until) r.pass = null;
    if (foe && !ahead) {
      // Up alongside their back wheel, then turn in.
      const side = r.off >= foe.off ? 1 : -1;
      const there = foe.gap < CAR_LENGTH + 0.4;
      to = there ? foe.off : foe.off + side * (CAR_WIDTH + 0.3);
      want = there ? foe.speed + 1 : Math.max(want, Math.min(foe.speed + 5, want * 1.15));
      if (there && foe.gap > 1 && Math.abs(r.off - foe.off) < CAR_WIDTH - 0.15) {
        hits.push({ racer: r.index, id: foe.id!, turn: side });
        r.grudge = null;
      }
    } else if (ahead && want > ahead.speed) {
      const room = (side: 1 | -1) => {
        const lane = ahead.off + side * (CAR_WIDTH + 0.4);
        if (Math.abs(lane) > edge) return Infinity;
        const taken = others.some(
          (c) => c.gap > -CAR_LENGTH - 1 && c.gap < 9 && Math.abs(c.off - lane) < CAR_WIDTH,
        );
        return taken ? Infinity : Math.abs(lane - r.off);
      };
      const [left, right] = [room(1), room(-1)];
      if (!r.pass && Math.min(left, right) < Infinity)
        r.pass = { side: left <= right ? 1 : -1, until: seconds + 2.5 };
      if (r.pass) to = Math.max(-edge, Math.min(edge, ahead.off + r.pass.side * (CAR_WIDTH + 0.4)));
      // Till they're clear of it, no faster than keeps them off its bumper.
      want = Math.min(want, Math.max(0, ahead.speed + (ahead.gap - CAR_LENGTH - 0.8) * 2));
    } else if (r.pass) {
      // Alongside: hold this bit of road until they're by.
      to = r.off;
    } else if (r.block && seconds < r.block.until) {
      to = r.block.off;
    } else if (seconds >= r.nextBlock && !r.slip) {
      // Somebody quicker coming up behind: move over in front of them. One move, then race on.
      const behind = others.find(
        (c) => c.gap < -CAR_LENGTH - 1.5 && c.gap > -12 && c.speed > r.speed,
      );
      if (behind && Math.abs(behind.off) <= edge) {
        r.block = { off: behind.off, until: seconds + 1.2 };
        r.nextBlock = seconds + 5 + random() * 5;
      }
    }

    // Leave room for whoever's alongside, and ease apart if they've touched.
    for (const c of others) {
      if (c === foe || Math.abs(c.gap) > CAR_LENGTH + 0.8) continue;
      if (r.off >= c.off) to = Math.max(to, c.off + CAR_WIDTH);
      else to = Math.min(to, c.off - CAR_WIDTH);
    }
    to = Math.max(-edge, Math.min(edge, to));
    if (r.slip === 'wide') to = -Math.sign(at(track, line.bend, r.dist)) * (track.width / 2 + 0.6);
    if (r.slip === 'wobble') to = r.off + Math.sin((r.slipEnds - seconds) * 9) * 2;

    // Steer over there: no quicker than a car can. (Stuck behind something, they can still
    // edge out round it.)
    const most = Math.min(4.5, Math.max(r.pass ? 1.5 : 0, r.speed * 0.3));
    const drift = Math.max(-most, Math.min(most, (to - r.off) * 2));
    r.drift += Math.max(-14 * dt, Math.min(14 * dt, drift - r.drift));
    const off = r.off + r.drift * dt;
    const verge = track.width / 2 + 0.6;
    r.off = Math.max(-verge, Math.min(verge, off));

    const accel = RIVAL_ACCEL * pace;
    r.speed = Math.max(
      0,
      r.speed + Math.max(-accel * 2.2 * dt, Math.min(accel * dt, want - r.speed)),
    );
    const was = r.dist;
    r.dist += (r.speed / shorter(r.off, at(track, line.bend, r.dist))) * dt;
    const home = track.laps * track.length;
    if (r.finishMs === null && r.dist >= home)
      r.finishMs = Math.round(
        (seconds - ((r.dist - home) / Math.max(0.01, r.dist - was)) * dt) * 1000,
      );
  });
  return hits;
}

/** When a racer still out there will be home, if nothing else happens (ms). */
export function dueHome(track: RaceTrack, r: RacerState, pace: number, seconds: number): number {
  if (r.finishMs !== null) return r.finishMs;
  const v = track.rivals[r.index]!.speed * r.form * pace * SURFACE_PACE[track.surface];
  return Math.round((seconds + (track.laps * track.length - r.dist) / v) * 1000);
}

/** Where a racer's car is, and which way it points (it leans into where it's drifting). */
export function racerPose(
  track: RaceTrack,
  r: { dist: number; off: number; drift: number; speed: number },
): { x: number; z: number; rotY: number } {
  const p = trackPoint(track, r.dist, r.off);
  // The heading, smoothed over the car's length (the line's made of short straight bits).
  const nose = trackPoint(track, r.dist + 1.6, r.off);
  const tail = trackPoint(track, r.dist - 1.6, r.off);
  const rotY = Math.atan2(nose.x - tail.x, nose.z - tail.z);
  return { x: p.x, z: p.z, rotY: rotY + Math.atan2(r.drift, Math.max(6, r.speed)) };
}

/** Which side of the center line a point is, as a racer counts it (+: left). */
export function offOnTrack(track: RaceTrack, along: number, x: number, z: number): number {
  const p = trackPoint(track, along, 0);
  return (x - p.x) * Math.cos(p.rotY) - (z - p.z) * Math.sin(p.rotY);
}

/** How long a racer's car is. */
export const racerLength = (track: TrackId, index: number): number =>
  CAR_MODELS[TRACKS[track].rivals[index]!.model].length;

/** Work the lines out ahead of time, so a race's first step isn't a slow one. */
export function readyLines(): void {
  for (const t of TRACK_IDS) lineOf(TRACKS[t]);
}

/** A car on the move that you might run into. */
export interface MovingCar {
  x: number;
  z: number;
  rotY: number;
  speed: number;
  length: number;
}

/** What running into a moving car does to the one you're driving. */
export interface Bump {
  x: number;
  z: number;
  speed: number;
  /** How hard it was (m/s they were closing at); 0 for leaning on each other. */
  force: number;
  /** Cars you caught by the corner hard enough to spin: which of `others`, and which way round. */
  spun: Array<{ which: number; turn: 1 | -1 }>;
}

/** Hit a car's corner sideways at this (m/s) or more and round it goes. */
export const SPIN_FORCE = 3;
/** How long a spun car is out of control (s), and how long after that it can't be spun again. */
export const SPIN_SECONDS = 1.4;
export const SPIN_SAFE_SECONDS = 2;

/**
 * Cars on the move aren't walls. Touch one and you're eased apart; run into the back of one
 * and you slow to about its speed. But turn into its back corner (or its front one) and it
 * spins out: the push lands away from its middle, and swings it round.
 */
export function bumpCars(
  pose: { x: number; z: number; rotY: number; speed: number },
  length: number,
  others: readonly MovingCar[],
): Bump | null {
  let { x, z, speed } = pose;
  let force = 0;
  let touched = false;
  const spun: Bump['spun'] = [];
  const fx = Math.sin(pose.rotY);
  const fz = Math.cos(pose.rotY);
  others.forEach((o, which) => {
    if (Math.hypot(o.x - x, o.z - z) > (o.length + length) / 2 + 1) return;
    let deep = 0;
    // The way out (from them to us), and where on them we touched.
    let [nx, nz, rx, rz] = [0, 0, 0, 0];
    const theirs = carHull(o, o.length);
    for (const a of carHull({ x, z, rotY: pose.rotY }, length))
      for (const b of theirs) {
        const d = Math.hypot(a.x - b.x, a.z - b.z);
        const over = a.r + b.r - d;
        if (over <= deep) continue;
        deep = over;
        // (Dead center on top of each other: off to the side.)
        [nx, nz] = d > 1e-6 ? [(a.x - b.x) / d, (a.z - b.z) / d] : [fz, -fx];
        [rx, rz] = [b.x - o.x, b.z - o.z];
      }
    if (deep === 0) return;
    touched = true;
    // How fast we're pushing into them, over and above how fast they're moving off.
    const ours = -(nx * fx + nz * fz) * speed;
    const away = -(nx * Math.sin(o.rotY) + nz * Math.cos(o.rotY)) * o.speed;
    const push = ours - away;
    // How far off their middle the push lands: that's what turns them (+: to their left).
    const lever = rx * nz - rz * nx;
    if (push > SPIN_FORCE && ours > SPIN_FORCE && Math.abs(lever) > 0.5) {
      spun.push({ which, turn: lever > 0 ? 1 : -1 });
      force = Math.max(force, push);
      speed *= 0.92;
    } else {
      // They're in front if the way out is backward.
      const front = -(nx * fx + nz * fz);
      const closing = speed - o.speed * Math.cos(o.rotY - pose.rotY);
      if (front > 0.6 && closing > 0) {
        speed = Math.max(0, speed - closing * 1.1);
        force = Math.max(force, closing);
      }
    }
    const next = { x: x + nx * deep * 0.6, z: z + nz * deep * 0.6, rotY: pose.rotY };
    if (onRoad(next, length) && !hitsObstacle(next, length)) ({ x, z } = next);
  });
  return touched ? { x, z, speed, force, spun } : null;
}

/** How far round a car is, `seconds` into a spin (radians): right round, easing in and out. */
export function spinAngle(seconds: number, turn: 1 | -1): number {
  const k = Math.max(0, Math.min(1, seconds / SPIN_SECONDS));
  return turn * Math.PI * 2 * k * k * (3 - 2 * k);
}

/**
 * Somebody hit this racer's corner: round they go. They lose ground they won't make up, and
 * they'll be after whoever did it. False if they're spinning (or only just stopped) already.
 */
export function knockRacer(
  r: RacerState,
  turn: 1 | -1,
  seconds: number,
  by: string | null,
): boolean {
  if (r.slip === 'spin' || seconds < r.safeUntil) return false;
  r.slip = 'spin';
  r.turn = turn;
  r.slipEnds = seconds + SPIN_SECONDS;
  r.safeUntil = r.slipEnds + SPIN_SAFE_SECONDS;
  r.nextSlip = Math.max(r.nextSlip, r.slipEnds + 6);
  r.lost += 10;
  r.pass = r.block = null;
  if (by) r.grudge = { id: by, until: r.slipEnds + 25 };
  return true;
}
