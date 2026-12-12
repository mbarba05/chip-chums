import { randomInt, randomUUID } from 'node:crypto';
import { Lobby } from './lobby';

/** Letters and digits that are hard to confuse when read aloud or typed (no 0/O, 1/I/L). */
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 6;

export interface LobbyManagerOptions {
  newId?: () => string;
  /** Injectable for tests; must return an integer in [0, max). */
  randomIndex?: (max: number) => number;
  capacity?: number;
  /** Clock handed to each lobby's tables. */
  now?: () => number;
}

/**
 * Creates, finds and cleans up lobbies.
 *
 * - Public matchmaking fills the busiest public lobby that still has room,
 *   so players land somewhere lively, and opens a new instance when all
 *   are full.
 * - Private lobbies get a random invite code (~887 million combinations)
 *   that friends use to join.
 * - Empty lobbies are deleted so the server doesn't leak memory.
 */
export class LobbyManager {
  readonly lobbies = new Map<string, Lobby>();
  private readonly byCode = new Map<string, Lobby>();
  private publicCounter = 0;
  private readonly newId: () => string;
  private readonly randomIndex: (max: number) => number;
  private readonly capacity: number | undefined;
  private readonly now: () => number;

  constructor(options: LobbyManagerOptions = {}) {
    this.newId = options.newId ?? randomUUID;
    this.randomIndex = options.randomIndex ?? ((max) => randomInt(max));
    this.capacity = options.capacity;
    this.now = options.now ?? Date.now;
  }

  /** The public lobby a new player should join (created if needed). */
  findPublic(): Lobby {
    let best: Lobby | undefined;
    for (const lobby of this.lobbies.values()) {
      if (lobby.kind !== 'public' || lobby.isFull) continue;
      if (!best || lobby.members.size > best.members.size) best = lobby;
    }
    if (best) return best;
    const lobby = new Lobby(
      this.newId(),
      'public',
      `Casino #${++this.publicCounter}`,
      null,
      this.capacity,
      this.now,
    );
    this.lobbies.set(lobby.id, lobby);
    return lobby;
  }

  createPrivate(ownerName: string): Lobby {
    const code = this.uniqueCode();
    const lobby = new Lobby(
      this.newId(),
      'private',
      `${ownerName}'s Casino`,
      code,
      this.capacity,
      this.now,
    );
    this.lobbies.set(lobby.id, lobby);
    this.byCode.set(code, lobby);
    return lobby;
  }

  /** Accepts a bare code ("K7MXQ2"), lowercase, or a full invite link ending in the code. */
  /** Accepts a bare code ("ab3k9z"), a path link (".../join/AB3K9Z") or a query link ("...?join=AB3K9Z"). */
  findByInvite(invite: string): Lobby | undefined {
    const match = /(?:^|[/=])([A-Za-z0-9]{6})\/?$/.exec(invite.trim());
    return match ? this.byCode.get(match[1]!.toUpperCase()) : undefined;
  }

  removeIfEmpty(lobby: Lobby): void {
    if (!lobby.isEmpty) return;
    this.lobbies.delete(lobby.id);
    if (lobby.inviteCode) this.byCode.delete(lobby.inviteCode);
  }

  private uniqueCode(): string {
    for (;;) {
      let code = '';
      for (let i = 0; i < CODE_LENGTH; i++)
        code += CODE_ALPHABET[this.randomIndex(CODE_ALPHABET.length)];
      if (!this.byCode.has(code)) return code;
    }
  }
}
