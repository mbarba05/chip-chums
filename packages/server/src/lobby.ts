import {
  CASINO_FLOOR,
  LOBBY_CAPACITY,
  type AreaLayout,
  type LobbyInfo,
  type LobbyKind,
  type PlayerSnapshot,
  type ServerMessage,
} from '@chip-chums/shared';
import type { Session } from './session';

/** One shared casino instance: everyone in it sees each other. */
export class Lobby {
  readonly members = new Map<string, Session>();
  /** Players who moved since the last broadcast tick. */
  readonly moved = new Set<string>();
  readonly layout: AreaLayout = CASINO_FLOOR;

  constructor(
    readonly id: string,
    readonly kind: LobbyKind,
    readonly name: string,
    /** Private lobbies only. */
    readonly inviteCode: string | null,
    readonly capacity = LOBBY_CAPACITY,
  ) {}

  get isFull(): boolean {
    return this.members.size >= this.capacity;
  }

  get isEmpty(): boolean {
    return this.members.size === 0;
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

  static snapshot(session: Session): PlayerSnapshot {
    return {
      id: session.id,
      name: session.name ?? '???',
      avatar: session.avatar!,
      x: session.x,
      z: session.z,
      rotY: session.rotY,
      tableId: session.tableId,
    };
  }
}
