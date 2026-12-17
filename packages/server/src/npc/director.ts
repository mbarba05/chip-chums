/**
 * Keeps each lobby lively with NPC patrons, without ever getting in the way.
 *
 * - Population: a few NPCs while real players are around (fewer as the
 *   lobby fills up), none at all in an empty lobby.
 * - Seats: at most half of any table (see Patron.mayTakeSeat), and an NPC
 *   stands up as soon as a real player walks up to a table with no free seat.
 */
import {
  ACCESSORY_COLORS,
  EYEWEAR,
  FACIAL_HAIR,
  FITS,
  HAIR_COLORS,
  HAIRSTYLES,
  HATS,
  SPECIES,
  TOPS,
  type Avatar,
} from '@chip-chums/shared';
import type { Lobby } from '../lobby';
import type { Session } from '../session';
import { NPC_CASH } from './activities';
import { NPC_BANKROLL, Patron, type Crowd, type PatronHost } from './patron';
import type { Random } from './strategy';

export const NPC_NAMES = [
  'Biscuit',
  'Pickles',
  'Waffles',
  'Noodle',
  'Peaches',
  'Mochi',
  'Pretzel',
  'Clover',
  'Ziggy',
  'Tofu',
  'Bubbles',
  'Juniper',
  'Nacho',
  'Pumpkin',
  'Marbles',
  'Sprout',
  'Dumpling',
  'Zigzag',
  'Taffy',
  'Pip',
];
const FURS = ['#ff9f3a', '#f5f0e6', '#9aa0b5', '#a0703a', '#ff7aa8', '#5b5b6e', '#d9a066'];
const OUTFITS = ['#3cc6c0', '#d9344a', '#4b8bff', '#ffc83d', '#7b4bd1', '#2fae64', '#ff8a3d'];

/**
 * NPC count for a lobby: 0 when empty, a crowd of 12 when quiet, and fewer as
 * real players arrive (at least 3, so the room never feels dead).
 */
export function targetPopulation(humans: number): number {
  if (humans === 0) return 0;
  return Math.max(3, 13 - humans);
}

export const NPC_SPAWN_GAP_MS = 2500;
/** After a nudge, how long until the player sits (the patron's out of the chair by then). */
export const NUDGE_SEAT_MS = 1200;

export interface DirectorHost extends PatronHost {
  /**
   * Create an NPC session inside the lobby (through the normal join path).
   * Quiet: nobody is told until `announce`, so it can be placed first.
   */
  addNpc(
    lobby: Lobby,
    name: string,
    avatar: Avatar,
    chips: number,
    deliver: Patron['deliver'],
    quiet?: boolean,
  ): Session | null;
  /** Tell the lobby about a quietly added NPC, wherever it is now. */
  announce(session: Session): void;
  removeNpc(session: Session): void;
}

export class NpcDirector {
  readonly patrons: Patron[] = [];
  private readonly crowd: Crowd = { patrons: this.patrons, claims: new Set(), held: new Map() };
  /** Players waiting to sit where a patron just got up for them. */
  private readonly waiting: Array<{ playerId: string; tableId: string; at: number }> = [];
  private nextSpawnAt = 0;
  private disposed = false;

  constructor(
    private readonly lobby: Lobby,
    private readonly host: DirectorHost,
    private readonly random: Random,
  ) {}

  tick(now: number): void {
    if (this.disposed) return;
    const target = targetPopulation(this.lobby.humanCount);
    if (this.patrons.length === 0 && target > 0) {
      // The casino just opened up (the first player arrived): it should already
      // be busy, with everyone at a table, on a couch or strolling around.
      for (let i = 0; i < target; i++) this.spawn(true);
      this.nextSpawnAt = now + NPC_SPAWN_GAP_MS;
    } else if (this.patrons.length < target && now >= this.nextSpawnAt) {
      // Later arrivals come in from the street, like players do.
      this.spawn();
      this.nextSpawnAt = now + NPC_SPAWN_GAP_MS;
    } else if (this.patrons.length > target) {
      // Send home someone who isn't in the middle of a game.
      const leaving =
        this.patrons.find((p) => !p.seatedAt && !p.session.perchId) ?? this.patrons[0]!;
      this.remove(leaving);
    }
    this.seatWaiting(now);
    for (const p of [...this.patrons]) p.tick(now);
  }

  /** Remove every NPC (the lobby emptied out). */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const p of [...this.patrons]) this.remove(p);
  }

  /**
   * A player nudged a patron for their seat at a full table: the patron says something,
   * gets up and walks off, and a moment later (once they're out of the chair) the player
   * sits down. The seat is kept from other patrons meanwhile. False if no patron sits there.
   */
  nudge(player: Session, tableId: string): boolean {
    const table = this.lobby.tables.get(tableId);
    if (!table) return false;
    const now = this.host.now();
    if ((this.crowd.held?.get(tableId) ?? 0) > now) return true; // someone's already getting up
    // The patron who's played longest… or simply the first one there.
    const npc = table.seats.find((s) => s?.isNpc);
    const patron = npc && this.patrons.find((p) => p.session === npc);
    if (!patron) return false;
    patron.makeWay();
    this.crowd.held?.set(tableId, now + NUDGE_SEAT_MS + 2000);
    this.waiting.push({ playerId: player.id, tableId, at: now + NUDGE_SEAT_MS });
    return true;
  }

  private seatWaiting(now: number): void {
    for (let i = this.waiting.length - 1; i >= 0; i--) {
      const w = this.waiting[i]!;
      if (now < w.at) continue;
      this.waiting.splice(i, 1);
      this.crowd.held?.delete(w.tableId);
      const player = this.lobby.members.get(w.playerId);
      // Still here, still standing: take the seat (through the usual checks).
      if (player && !player.tableId && !player.carId)
        this.host.receive(player, { type: 'sit', tableId: w.tableId });
    }
  }

  private spawn(settled = false): void {
    const used = new Set(this.patrons.map((p) => p.session.name));
    const free = NPC_NAMES.filter((n) => !used.has(n));
    const name = free[Math.floor(this.random() * free.length)] ?? 'Patron';
    const pick = <T>(xs: readonly T[]) => xs[Math.floor(this.random() * xs.length)]!;
    // Dressed from the shops in town: everyone a little different (some plain).
    const some = <T>(xs: readonly T[], chance: number) =>
      this.random() < chance ? pick(xs) : undefined;
    const avatar: Avatar = {
      species: pick(SPECIES),
      fur: pick(FURS),
      outfit: pick(OUTFITS),
      top: pick(TOPS),
      fit: pick(FITS),
      hat: some(HATS, 0.4),
      hatColor: pick(ACCESSORY_COLORS).color,
      eyewear: some(EYEWEAR, 0.3),
      hair: some(HAIRSTYLES, 0.5),
      hairColor: some(HAIR_COLORS, 0.6)?.color,
      facial: some(FACIAL_HAIR, 0.25),
    };
    for (const k of Object.keys(avatar) as (keyof Avatar)[])
      if (avatar[k] === undefined) delete avatar[k];
    // The session is created before its Patron exists, so deliver through a holder.
    const ref: { patron?: Patron } = {};
    const session = this.host.addNpc(
      this.lobby,
      name,
      avatar,
      NPC_BANKROLL,
      (m) => ref.patron?.deliver(m),
      settled,
    );
    if (!session) return;
    session.account.cash = NPC_CASH; // pocket money for the bar
    ref.patron = new Patron(session, this.lobby, this.host, this.random, this.crowd);
    this.patrons.push(ref.patron);
    if (settled) {
      ref.patron.settle();
      this.host.announce(session);
    }
  }

  private remove(patron: Patron): void {
    patron.releaseClaim();
    this.patrons.splice(this.patrons.indexOf(patron), 1);
    this.host.removeNpc(patron.session);
  }
}
