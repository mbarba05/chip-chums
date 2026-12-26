import {
  CASINO_FLOOR,
  LOBBY_CAPACITY,
  type AreaLayout,
  type LobbyInfo,
  type LobbyKind,
  type PlayerSnapshot,
  type ServerMessage,
  NATURAL_SKY,
  type SkySetting,
} from '@chip-chums/shared';
import type { Session } from './session';
import { createTable } from './tables/createTable';
import type { Table } from './tables/table';

/** One shared casino instance: everyone in it sees each other. */
export class Lobby {
  readonly members = new Map<string, Session>();
  /** Players who moved since the last broadcast tick. */
  readonly moved = new Set<string>();
  readonly layout: AreaLayout = CASINO_FLOOR;
  readonly tables = new Map<string, Table>();
  /** The time and weather, if a mod's changed them. */
  sky: SkySetting = NATURAL_SKY;

  constructor(
    readonly id: string,
    readonly kind: LobbyKind,
    readonly name: string,
    /** Private lobbies only. */
    readonly inviteCode: string | null,
    readonly capacity = LOBBY_CAPACITY,
    now: () => number = Date.now,
  ) {
    for (const t of this.layout.tables) this.tables.set(t.id, createTable(t, this, now));
  }

  /** Real (connected) players. NPC patrons never count toward capacity or matchmaking. */
  get humanCount(): number {
    let n = 0;
    for (const m of this.members.values()) if (!m.isNpc) n++;
    return n;
  }

  get isFull(): boolean {
    return this.humanCount >= this.capacity;
  }

  /** No real players left (any NPCs are about to be sent home). */
  get isEmpty(): boolean {
    return this.humanCount === 0;
  }

  info(): LobbyInfo {
    return {
      id: this.id,
      kind: this.kind,
      name: this.name,
      inviteCode: this.inviteCode,
      capacity: this.capacity,
    };
  }

  /** Send a message to every member, optionally skipping one player. */
  broadcast(message: ServerMessage, exceptId?: string): void {
    for (const member of this.members.values()) if (member.id !== exceptId) member.send(message);
  }

  /** Who's sitting on a lounge seat, if anyone. */
  perchedOn(seatId: string): Session | undefined {
    for (const m of this.members.values()) if (m.perchId === seatId) return m;
    return undefined;
  }

  static snapshot(session: Session): PlayerSnapshot {
    return {
      id: session.id,
      name: session.name ?? '???',
      avatar: session.avatar!,
      x: session.x,
      z: session.z,
      rotY: session.rotY,
      tableId: session.tableId,
      npc: session.isNpc,
      drink: session.drinkStatus,
      perch: session.perchId,
      level: session.level,
      job: session.job,
      ...(session.gun ? { gun: session.gun } : {}),
    };
  }
}
