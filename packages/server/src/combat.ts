/**
 * Punches and guns (see the shared weapons.ts). Players say who they hit; whether they could
 * have is checked here, and so is what it does to them.
 */
import {
  GUNS,
  GUN_STAND,
  PUNCH_GAP_MS,
  PUNCH_SHOVE,
  SHOT_EARLY_MS,
  SLAP_DOWN_MS,
  SLAP_REACH,
  UP_AGAIN_SAFE_MS,
  couldHit,
  pedestrianPose,
  pedestrians,
  punchDamage,
  slapLanding,
  type AreaLayout,
  type GunId,
  type ServerMessage,
} from '@chip-chums/shared';
import type { Police } from './cars/police';
import { SERVER_CONFIG } from './config';
import type { Lobby } from './lobby';
import type { Session } from './session';

type Point = { x: number; z: number };

export interface CombatHost {
  now(): number;
  fail(
    session: Session,
    code: 'too_far' | 'illegal_action' | 'insufficient_chips',
    why: string,
  ): void;
  log(session: Session, kind: 'gun', cashDelta: number): void;
  lobbyOf(session: Session): Lobby | undefined;
  police(lobby: Lobby): Police;
  areaOf(lobby: Lobby, session: Session): AreaLayout;
  strength(session: Session): number;
  /** Take some health off. True if that was the last of it. */
  hurt(session: Session, amount: number): boolean;
  /** In a paintball match, or lifting weights, or anything else a gun's got no business in. */
  busy(lobby: Lobby, session: Session): boolean;
  /** Until when each of the townsfolk is lying flat. */
  readonly townieDownUntil: Map<string, number>;
  /** One of the townsfolk was knocked flat. */
  floored(lobby: Lobby, by: Session, townie: string): void;
}

/** Being reported for shooting counts at most this often (ms), or one burst would be five stars. */
const REPORT_MS = 2500;

export class Combat {
  private readonly nextShot = new WeakMap<Session, number>();
  private readonly nextPunch = new WeakMap<Session, number>();
  private readonly reported = new WeakMap<Session, number>();

  constructor(private readonly host: CombatHost) {}

  owned(session: Session): GunId[] {
    return session.account.stats.guns ?? [];
  }

  tell(session: Session): void {
    if (!session.isNpc) session.send({ type: 'guns', owned: this.owned(session) });
  }

  /** On their feet, and not only just: fair game. */
  private fair(target: Session): boolean {
    return (
      this.host.now() >= target.knockedUntil + (target.knockedUntil ? UP_AGAIN_SAFE_MS : 0) &&
      !target.tableId &&
      !target.perchId
    );
  }

  private standing(session: Session): boolean {
    const now = this.host.now();
    return (
      !session.tableId &&
      !session.perchId &&
      !session.carId &&
      !session.asleep(now) &&
      now >= session.knockedUntil
    );
  }

  punch(session: Session, targetId: string): void {
    const lobby = this.host.lobbyOf(session);
    if (!lobby || !this.standing(session)) return;
    const now = this.host.now();
    if (now < (this.nextPunch.get(session) ?? 0) - SHOT_EARLY_MS) return;
    const target = lobby.members.get(targetId);
    if (!target || target === session || target.carId || !this.fair(target)) return;
    const far = Math.hypot(target.x - session.x, target.z - session.z);
    if (target.level !== session.level || far > SLAP_REACH + SERVER_CONFIG.moveTolerance)
      return this.host.fail(session, 'too_far', 'Get closer');
    this.nextPunch.set(session, now + PUNCH_GAP_MS);
    const to = slapLanding(
      this.host.areaOf(lobby, target),
      session,
      target,
      session.rotY,
      PUNCH_SHOVE,
    );
    Object.assign(target, { x: to.x, z: to.z, level: to.level, lastMoveAt: now });
    lobby.moved.add(target.id);
    lobby.broadcast({ type: 'punched', by: session.id, target: target.id, x: to.x, z: to.z });
    this.host.hurt(target, punchDamage(this.host.strength(session)));
  }

  buy(session: Session, gun: GunId): void {
    const { account } = session;
    const far = Math.hypot(session.x - GUN_STAND.x, session.z - GUN_STAND.z);
    if (session.level !== 0 || far > GUN_STAND.reach + SERVER_CONFIG.moveTolerance)
      return this.host.fail(session, 'too_far', 'Go to the gun stand at Chip Range');
    if (this.owned(session).includes(gun))
      return this.host.fail(session, 'illegal_action', 'You’ve got one of those');
    const { price } = GUNS[gun];
    if (account.cash < price)
      return this.host.fail(session, 'insufficient_chips', `That’s ${price} cash`);
    account.cash -= price;
    account.stats.guns = [...this.owned(session), gun];
    account.dirty = true;
    this.host.log(session, 'gun', -price);
    this.tell(session);
  }

  draw(session: Session, gun: GunId | null): void {
    const lobby = this.host.lobbyOf(session);
    if (!lobby || gun === session.gun) return;
    if (gun) {
      if (!this.owned(session).includes(gun) || !this.standing(session)) return;
      if (!this.host.police(lobby).outside(session) || this.host.busy(lobby, session)) return;
    }
    session.gun = gun;
    lobby.broadcast({ type: 'gunDrawn', id: session.id, gun });
  }

  shoot(
    session: Session,
    yaw: number,
    ends: Array<[number, number, number]>,
    hits: ReadonlyArray<{ id: string; n: number }>,
  ): void {
    const lobby = this.host.lobbyOf(session);
    const { gun } = session;
    if (!lobby || !gun || !this.standing(session)) return;
    const police = this.host.police(lobby);
    if (!police.outside(session) || this.host.busy(lobby, session)) return;
    const now = this.host.now();
    const due = this.nextShot.get(session) ?? 0;
    if (now < due - SHOT_EARLY_MS) return;
    this.nextShot.set(session, Math.max(now, due) + GUNS[gun].gapMs);
    const { damage, pellets, range } = GUNS[gun];
    // Nothing drawn going further than it could.
    const seen = ends
      .slice(0, pellets)
      .filter(([x, , z]) => Math.hypot(x - session.x, z - session.z) < range + 5);
    const hit: string[] = [];
    const could = (to: Point) => couldHit(lobby.layout, gun, session, yaw, to);
    const after: ServerMessage[] = [];
    const hurt: Array<[Session, number]> = [];
    let shotSomeone = false;
    let shotPolice = false;
    let left = pellets;
    for (const { id, n } of hits) {
      const much = Math.min(n, left) * damage;
      if (much <= 0 || hit.includes(id)) continue;
      if (id.startsWith('police-')) {
        const at = police.officerAt(id);
        if (!at || !could(at)) continue;
        shotPolice = true;
        police.shot(session, id, much);
      } else if (id.startsWith('townie-')) {
        const at = this.townieInTheWay(id, could);
        if (!at) continue;
        this.host.townieDownUntil.set(id, now + SLAP_DOWN_MS);
        const to = slapLanding(lobby.layout, session, { ...at, level: 0 }, yaw, 2.5);
        const flat = { x: to.x, z: to.z };
        after.push({ type: 'slapped', shot: true, by: session.id, target: id, from: at, to: flat });
        shotSomeone = true;
      } else {
        const target = lobby.members.get(id);
        if (!target || target === session || target.isNpc || target.carId) continue;
        if (!this.fair(target) || !police.outside(target) || !could(target)) continue;
        if (this.host.busy(lobby, target)) continue;
        hurt.push([target, much]);
        shotSomeone = true;
      }
      left -= n;
      hit.push(id);
    }
    lobby.broadcast({ type: 'shots', by: session.id, gun, ends: seen, hit });
    for (const m of after) lobby.broadcast(m);
    for (const id of hit) if (id.startsWith('townie-')) this.host.floored(lobby, session, id);
    for (const [target, much] of hurt) this.host.hurt(target, much);
    if (!shotSomeone && !shotPolice && !police.watched(session)) return;
    if (now - (this.reported.get(session) ?? -Infinity) < REPORT_MS) return;
    this.reported.set(session, now);
    police.crime(session, shotPolice ? 'shootPolice' : 'shooting');
  }

  /** Where one of the townsfolk was (around now: clocks differ a little) if they could be hit. */
  private townieInTheWay(id: string, could: (at: Point) => boolean): Point | null {
    const now = this.host.now();
    const p = pedestrians().find((t) => t.id === id);
    if (!p || now < (this.host.townieDownUntil.get(id) ?? 0)) return null;
    for (const dt of [0, -250, 250, -500, 500, -1000, 1000, -1500, 1500]) {
      const { x, z, activity } = pedestrianPose(p, (now + dt) / 1000);
      if ((activity === 'walk' || activity === 'browse') && could({ x, z })) return { x, z };
    }
    return null;
  }
}
