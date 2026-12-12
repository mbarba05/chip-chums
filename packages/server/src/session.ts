import type { Avatar, ServerMessage } from '@chip-chums/shared';

/** Minimal transport the game server needs; implemented by WebSockets (or fakes in tests). */
export interface Transport {
  send(text: string): void;
  close(code?: number, reason?: string): void;
}

/** One connected player. */
export class Session {
  name: string | null = null;
  avatar: Avatar | null = null;
  lobbyId: string | null = null;
  tableId: string | null = null;
  x = 0;
  z = 0;
  rotY = 0;
  /** Server time (ms) of the last accepted movement update. */
  lastMoveAt = 0;

  constructor(
    readonly id: string,
    public chips: number,
    private readonly transport: Transport,
  ) {}

  /** True once the player has completed the hello handshake. */
  get ready(): boolean {
    return this.name !== null;
  }

  send(message: ServerMessage): void {
    this.transport.send(JSON.stringify(message));
  }

  close(code?: number, reason?: string): void {
    this.transport.close(code, reason);
  }
}
