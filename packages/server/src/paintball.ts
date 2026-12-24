/**
 * Paintball matches at Splat Park, one per lobby (see the shared paintball.ts).
 *
 * Players sign up at the desk and are put on the field. Computer players (bots) fill the
 * field up to PAINT_FIGHTERS: they run between spots in the open, and fire at whoever they
 * can see, not always straight. Every shot (a player's or a bot's) is settled here: the
 * first fighter or bunker along its line. A tagged fighter is out for a moment (a player
 * can't move), then back in at the edge of the field furthest from whoever tagged them.
 */
import {
  BOT_NAMES,
  PAINT_COLORS,
  PAINT_COVER,
  PAINT_FEE,
  PAINT_FIELD,
  PAINT_FIGHTERS,
  PAINT_FIRE_EARLY_MS,
  PAINT_FIRE_MS,
  PAINT_HIT_RADIUS,
  PAINT_EYE,
  PAINT_EYE_CROUCHED,
  pitchAt,
  PAINT_LATE_MS,
  PAINT_MATCH_MS,
  PAINT_OUT_MS,
  PAINT_SAFE_MS,
  PAINT_SPAWNS,
  atPaintDesk,
  clearShot,
  isWalkable,
  onField,
  paintPrize,
  paintRay,
  type PaintMatchView,
} from '@chip-chums/shared';
import { SERVER_CONFIG } from './config';
import type { Lobby } from './lobby';
import { randomInt } from './random';
import type { Session } from './session';

/** A bot's running speed (m/s): a little slower than a player's sprint. */
const BOT_SPEED = 3.6;
/**
 * Bots take this long (plus up to the spread) to aim at a player they've just seen, and a
 * moment at another bot; then fire every BOT_FIRE_MS or so.
 */
const BOT_REACT_MS = 1100;
const BOT_REACT_SPREAD_MS = 700;
const BOT_REACT_BOT_MS = 400;
const BOT_FIRE_MS = 1100;
const BOT_FIRE_SPREAD_MS = 1000;
/** How far a bot looks for someone to shoot at. */
const BOT_SIGHT = 26;
/** Cover grown by this, for walking round it rather than through. */
const WALK_CLEAR = 0.7;
const WALK_COVER = PAINT_COVER.map((c) => ({ ...c, r: c.r + WALK_CLEAR }));

/**
 * How far back (ms) a shooter's screen may be, and how far (m) from where someone really was
 * they may have been drawn (moves are smoothed): any more and it's not believed.
 */
const SEEN_MS = 700;
const SEEN_SLACK = 0.4;

const random = () => randomInt(1_000_000) / 1_000_000;

interface Fighter {
  id: string;
  name: string;
  bot: boolean;
  color: string;
  score: number;
  outs: number;
  /** Tagged: out until then; and safe (just back in) until then. */
  outUntil: number;
  safeUntil: number;
  /** Not yet put back on the field after being out. */
  waiting: boolean;
  /** Players only: when the next shot is due. */
  shotDueAt: number;
  /** Where they've been lately. */
  trail: Array<{ at: number; x: number; z: number }>;
  /** Bots only: where they are and are heading, and when they next think of firing. */
  x: number;
  z: number;
  rotY: number;
  goal: { x: number; z: number } | null;
  pauseUntil: number;
  nextShotAt: number;
  /** Down behind cover (a smaller target). */
  crouched: boolean;
  /** Bots only: who they've got their eye on, and since when (they take a moment to aim). */
  spotted: { id: string; since: number; warned: boolean } | null;
}

interface Match {
  endsAt: number;
  fighters: Map<string, Fighter>;
}

export interface PaintHost {
  now(): number;
  fail(
    session: Session,
    code: 'too_far' | 'illegal_action' | 'insufficient_chips',
    message: string,
  ): void;
  log(session: Session, cashDelta: number): void;
}

export class PaintballArena {
  private match: Match | null = null;
  private botCount = 0;
  private ticks = 0;

  constructor(
    private readonly lobby: Lobby,
    private readonly host: PaintHost,
  ) {}

  /** In the match now (and so not free to wander off the field). */
  playing(session: Session): boolean {
    return !!this.match?.fighters.has(session.id);
  }

  view(): PaintMatchView | null {
    const m = this.match;
    if (!m) return null;
    return {
      endsAt: m.endsAt,
      fighters: [...m.fighters.values()].map((f) => ({
        id: f.id,
        name: f.name,
        bot: f.bot,
        color: f.color,
        score: f.score,
      })),
    };
  }

  /** Tell a player joining the lobby what's going on at the field. */
  hello(session: Session): void {
    if (this.match) session.send({ type: 'paintMatch', match: this.view() });
  }

  join(session: Session): void {
    const now = this.host.now();
    if (session.isNpc || this.playing(session)) return;
    if (session.carId || session.tableId || session.perchId)
      return this.host.fail(session, 'illegal_action', 'Not from there');
    if (session.level !== 0 || !atPaintDesk(session, SERVER_CONFIG.moveTolerance))
      return this.host.fail(session, 'too_far', 'Sign up at the paintball desk');
    const m = this.match;
    if (m && m.endsAt - now < PAINT_LATE_MS)
      return this.host.fail(session, 'illegal_action', 'This match is nearly over: next one soon');
    const humans = m ? [...m.fighters.values()].filter((f) => !f.bot).length : 0;
    if (humans >= PAINT_FIGHTERS)
      return this.host.fail(session, 'illegal_action', 'The field’s full: wait for the next match');
    if (session.account.cash < PAINT_FEE)
      return this.host.fail(session, 'insufficient_chips', `A match costs ${PAINT_FEE} cash`);
    session.account.cash -= PAINT_FEE;
    session.account.dirty = true;
    this.host.log(session, -PAINT_FEE);
    const match = (this.match ??= { endsAt: now + PAINT_MATCH_MS, fighters: new Map() });
    // Someone joining takes a bot's place.
    const bot = [...match.fighters.values()].find((f) => f.bot);
    if (bot && match.fighters.size >= PAINT_FIGHTERS) match.fighters.delete(bot.id);
    const f = this.fighter(session.id, session.name ?? 'Player', false);
    match.fighters.set(f.id, f);
    this.fillBots(now);
    this.respawn(f, session, now, null);
    this.sendMatch();
  }

  /** Quit (walked off the field, or asked to): no refund, no prize. */
  leave(session: Session): void {
    const m = this.match;
    if (!m?.fighters.delete(session.id)) return;
    session.knockedUntil = 0;
    session.send({ type: 'paintMatch', match: null });
    if (![...m.fighters.values()].some((f) => !f.bot)) return this.end(this.host.now());
    this.fillBots(this.host.now());
    this.sendMatch();
  }

  /** A player crouches or stands. */
  crouch(session: Session, on: boolean): void {
    const f = this.match?.fighters.get(session.id);
    if (!f || f.crouched === on) return;
    f.crouched = on;
    this.lobby.broadcast({ type: 'paintCrouch', id: f.id, on });
  }

  /** A player fires. */
  shoot(
    session: Session,
    yaw: number,
    pitch = 0,
    seen: ReadonlyArray<{ id: string; x: number; z: number }> = [],
  ): void {
    const m = this.match;
    const f = m?.fighters.get(session.id);
    const now = this.host.now();
    if (!m || !f || now < f.outUntil || now < f.shotDueAt - PAINT_FIRE_EARLY_MS) return;
    // The next is due a full wait after this one was, so arriving early gains nothing.
    f.shotDueAt = Math.max(now, f.shotDueAt) + PAINT_FIRE_MS;
    this.fire(f, { x: session.x, z: session.z }, yaw, now, pitch, seen);
  }

  tick(now: number): void {
    const m = this.match;
    if (!m) return;
    if (now >= m.endsAt) return this.end(now);
    for (const f of m.fighters.values()) {
      const session = f.bot ? undefined : this.lobby.members.get(f.id);
      if (!f.bot && !session) {
        m.fighters.delete(f.id);
        continue;
      }
      if (f.waiting && now >= f.outUntil) this.respawn(f, session, now, null);
      if (f.bot && !f.waiting) this.thinkBot(f, now);
      f.trail.push({ at: now, ...this.where(f) });
      while (now - f.trail[0]!.at > SEEN_MS) f.trail.shift();
    }
    // The bots' places, every other tick.
    if (++this.ticks % 2 === 0) {
      const bots = [...m.fighters.values()]
        .filter((f) => f.bot)
        .map((f) => ({
          id: f.id,
          x: round(f.x),
          z: round(f.z),
          rotY: round(f.rotY),
          crouched: f.crouched,
        }));
      this.lobby.broadcast({ type: 'paintBots', bots });
    }
  }

  // ---------------------------------------------------------------- the match

  private fighter(id: string, name: string, bot: boolean): Fighter {
    const used = new Set([...(this.match?.fighters.values() ?? [])].map((f) => f.color));
    const color = PAINT_COLORS.find((c) => !used.has(c)) ?? PAINT_COLORS[0];
    return {
      id,
      name,
      bot,
      color,
      score: 0,
      outs: 0,
      outUntil: 0,
      safeUntil: 0,
      waiting: false,
      shotDueAt: 0,
      trail: [],
      x: 0,
      z: 0,
      rotY: 0,
      goal: null,
      pauseUntil: 0,
      nextShotAt: 0,
      crouched: false,
      spotted: null,
    };
  }

  private fillBots(now: number): void {
    const m = this.match!;
    while (m.fighters.size < PAINT_FIGHTERS) {
      const n = this.botCount++;
      const used = new Set([...m.fighters.values()].map((f) => f.name));
      const name = BOT_NAMES.find((b) => !used.has(b)) ?? `Bot ${n}`;
      const bot = this.fighter(`paintbot-${n}`, name, true);
      bot.nextShotAt = now + 1500 + random() * 1500;
      m.fighters.set(bot.id, bot);
      this.respawn(bot, undefined, now, null);
    }
  }

  /** Onto the field at the spawn furthest from `away` (whoever tagged them), or any free one. */
  private respawn(
    f: Fighter,
    session: Session | undefined,
    now: number,
    away: string | null,
  ): void {
    const m = this.match!;
    const others = [...m.fighters.values()].filter((o) => o !== f).map((o) => this.where(o));
    const threat = away ? m.fighters.get(away) : undefined;
    const from = threat ? this.where(threat) : null;
    // Furthest from the one who tagged you; else furthest from everyone.
    const score = (p: { x: number; z: number }) =>
      from
        ? Math.hypot(p.x - from.x, p.z - from.z)
        : Math.min(99, ...others.map((o) => Math.hypot(p.x - o.x, p.z - o.z)));
    const spot = [...PAINT_SPAWNS].sort((a, b) => score(b) - score(a))[random() < 0.7 ? 0 : 1]!;
    f.waiting = false;
    f.trail = [];
    f.safeUntil = now + PAINT_SAFE_MS;
    f.goal = null;
    f.pauseUntil = now + 400;
    if (session) {
      session.x = spot.x;
      session.z = spot.z;
      session.level = 0;
      session.lastMoveAt = now;
      session.knockedUntil = 0;
      this.lobby.moved.add(session.id);
    } else {
      f.x = spot.x;
      f.z = spot.z;
    }
    this.lobby.broadcast({ type: 'paintRespawn', id: f.id, x: spot.x, z: spot.z });
  }

  private where(f: Fighter): { x: number; z: number } {
    const s = f.bot ? undefined : this.lobby.members.get(f.id);
    return s ? { x: s.x, z: s.z } : { x: f.x, z: f.z };
  }

  /**
   * Where a shooter saw them, if they really were about there a moment ago: what you see on
   * screen is always slightly out of date, and aiming true at that should count.
   */
  private seenAt(
    f: Fighter,
    seen: ReadonlyArray<{ id: string; x: number; z: number }>,
  ): { x: number; z: number } {
    const now = this.where(f);
    const said = seen.find((s) => s.id === f.id);
    if (!said) return now;
    const path = [...f.trail, now];
    const near = path.some((p, i) => offPath(said, path[i - 1] ?? p, p) <= SEEN_SLACK);
    return near ? { x: said.x, z: said.z } : now;
  }

  /** A ball from `from` heading `yaw`: who (if anyone) it tags. */
  private fire(
    f: Fighter,
    from: { x: number; z: number },
    yaw: number,
    now: number,
    pitch: number,
    seen: ReadonlyArray<{ id: string; x: number; z: number }> = [],
  ): void {
    const m = this.match!;
    const targets = [...m.fighters.values()]
      .filter((o) => o !== f && !o.waiting)
      .map((o) => ({ id: o.id, crouched: o.crouched, ...this.seenAt(o, seen) }));
    const eye = f.crouched ? PAINT_EYE_CROUCHED : PAINT_EYE;
    const { hit: struck, end, endY } = paintRay(from, yaw, targets, undefined, pitch, eye);
    // Just back in, they can't be tagged yet: it bursts on them, but doesn't count.
    const safe = struck !== null && now < m.fighters.get(struck)!.safeUntil;
    const hit = safe ? null : struck;
    this.lobby.broadcast({
      type: 'paintSplat',
      by: f.id,
      from,
      to: end,
      fromY: eye,
      toY: endY,
      hit,
      ...(safe ? { safe: struck } : {}),
    });
    const victim = hit ? m.fighters.get(hit) : undefined;
    if (!victim) return;
    f.score++;
    victim.outs++;
    victim.waiting = true;
    victim.outUntil = now + PAINT_OUT_MS;
    victim.goal = null;
    // A tagged player can't move till they're back in.
    const session = victim.bot ? undefined : this.lobby.members.get(victim.id);
    if (session) session.knockedUntil = victim.outUntil;
    this.sendMatch();
  }

  private end(now: number): void {
    const m = this.match;
    if (!m) return;
    this.match = null;
    const board = [...m.fighters.values()].sort((a, b) => b.score - a.score || a.outs - b.outs);
    const top = board[0];
    board.forEach((f, i) => {
      if (f.bot) return;
      const session = this.lobby.members.get(f.id);
      if (!session) return;
      const won = f === top && f.score > 0;
      const prize = paintPrize(f.score, won);
      if (prize > 0) {
        session.account.cash += prize;
        session.account.dirty = true;
        this.host.log(session, prize);
      }
      session.knockedUntil = 0;
      session.send({
        type: 'paintResult',
        tags: f.score,
        outs: f.outs,
        rank: i + 1,
        prize,
        board: board.map((b) => ({ name: b.name, score: b.score, bot: b.bot })),
      });
    });
    void now;
    this.lobby.broadcast({ type: 'paintMatch', match: null });
    this.lobby.broadcast({ type: 'paintBots', bots: [] });
  }

  private sendMatch(): void {
    this.lobby.broadcast({ type: 'paintMatch', match: this.view() });
  }

  // ---------------------------------------------------------------- the bots

  private thinkBot(f: Fighter, now: number): void {
    const m = this.match!;
    const dt = 1 / SERVER_CONFIG.tickRate;
    // Someone to shoot at: the nearest in sight (players first, if about as near).
    if (now >= f.nextShotAt) {
      const seen = [...m.fighters.values()]
        .filter((o) => o !== f && !o.waiting && now >= o.safeUntil)
        .map((o) => ({ o, at: this.where(o) }))
        .map((t) => ({ ...t, d: Math.hypot(t.at.x - f.x, t.at.z - f.z) - (t.o.bot ? 0 : 4) }))
        .filter((t) => t.d < BOT_SIGHT && clearShot(f, t.at))
        .sort((a, b) => a.d - b.d)[0];
      if (seen) {
        f.rotY = Math.atan2(seen.at.x - f.x, seen.at.z - f.z);
        // Someone new in sight: it takes a moment to turn and aim (longer at a player).
        if (f.spotted?.id !== seen.o.id) {
          const react = seen.o.bot
            ? BOT_REACT_BOT_MS
            : BOT_REACT_MS + random() * BOT_REACT_SPREAD_MS;
          f.spotted = { id: seen.o.id, since: now + react, warned: seen.o.bot };
          f.nextShotAt = now + react;
          return;
        }
        const exact = f.rotY;
        const d = Math.hypot(seen.at.x - f.x, seen.at.z - f.z);
        // Better up close; never perfect; worse at a player, and worse still at one crouched.
        // The first ball at a player always goes wide: a warning to duck.
        const skill =
          Math.max(0.15, 0.7 - d / 35) * (seen.o.bot ? 1 : 0.7) * (seen.o.crouched ? 0.55 : 1);
        const onTarget = f.spotted.warned && random() < skill;
        f.spotted.warned = true;
        f.crouched = false;
        // A miss really misses: wide enough at any range to clear them (and a bit more).
        const wide = Math.atan2(PAINT_HIT_RADIUS + 0.5, d) + random() * 0.12;
        const wobble = onTarget ? 0 : wide * (random() < 0.5 ? -1 : 1);
        f.rotY = exact + wobble;
        // Aimed at their middle (standing up to fire, from a bot's own eyes).
        const pitch = pitchAt(d, PAINT_EYE, !!seen.o.crouched);
        this.fire(f, { x: f.x, z: f.z }, f.rotY, now, pitch);
        f.nextShotAt = now + BOT_FIRE_MS + random() * BOT_FIRE_SPREAD_MS;
        f.pauseUntil = Math.max(f.pauseUntil, now + 250);
        return;
      }
      f.spotted = null;
      f.nextShotAt = now + 300;
    }
    if (now < f.pauseUntil) return;
    if (!f.goal) {
      f.goal = this.pickGoal(f);
      if (!f.goal) {
        f.pauseUntil = now + 500;
        return;
      }
    }
    const dx = f.goal.x - f.x;
    const dz = f.goal.z - f.z;
    const d = Math.hypot(dx, dz);
    const step = BOT_SPEED * dt;
    if (d <= step) {
      f.x = f.goal.x;
      f.z = f.goal.z;
      f.goal = null;
      // A breather (crouched behind cover, with luck) before moving on.
      f.pauseUntil = now + 500 + random() * 1600;
      f.crouched = true;
      return;
    }
    const nx = f.x + (dx / d) * step;
    const nz = f.z + (dz / d) * step;
    if (!isWalkable(this.lobby.layout, nx, nz, 0) || !onField({ x: nx, z: nz })) {
      f.goal = null;
      return;
    }
    f.x = nx;
    f.z = nz;
    f.crouched = false;
    f.rotY = Math.atan2(dx, dz);
  }

  /** Somewhere on the field a few meters off that's a straight, clear run from here. */
  private pickGoal(f: Fighter): { x: number; z: number } | null {
    const F = PAINT_FIELD;
    for (let i = 0; i < 12; i++) {
      const a = random() * Math.PI * 2;
      const r = 4 + random() * 9;
      const p = { x: f.x + Math.sin(a) * r, z: f.z + Math.cos(a) * r };
      if (p.x < F.minX + 1.5 || p.x > F.maxX - 1.5 || p.z < F.minZ + 1.5 || p.z > F.maxZ - 1.5)
        continue;
      if (!isWalkable(this.lobby.layout, p.x, p.z, 0)) continue;
      if (clearShot(f, p, WALK_COVER)) return p;
    }
    return null;
  }
}

/** How far a point is from the straight line between two others. */
function offPath(
  p: { x: number; z: number },
  a: { x: number; z: number },
  b: { x: number; z: number },
): number {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const long = dx * dx + dz * dz;
  const t = long ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / long)) : 0;
  return Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t);
}

const round = (n: number) => Math.round(n * 100) / 100;
