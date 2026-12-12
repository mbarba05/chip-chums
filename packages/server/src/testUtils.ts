import type { ServerMessage } from '@chip-chums/shared';
import type { GameServer } from './gameServer';
import type { Session } from './session';

/** A fake player connection that records everything the server sends it. */
export class FakeClient {
  readonly inbox: ServerMessage[] = [];
  closed: { code?: number | undefined; reason?: string | undefined } | null = null;
  readonly session: Session;

  constructor(private readonly server: GameServer) {
    this.session = server.connect({
      send: (text) => this.inbox.push(JSON.parse(text) as ServerMessage),
      close: (code, reason) => (this.closed = { code, reason }),
    });
  }

  send(message: object): void {
    this.server.receive(this.session, JSON.stringify(message));
  }

  hello(name = 'Mango'): this {
    this.send({
      type: 'hello',
      protocol: 1,
      name,
      avatar: { species: 'cat', fur: '#ff9f3a', outfit: '#3cc6c0' },
    });
    return this;
  }

  /** Messages of one type, in arrival order. */
  received<T extends ServerMessage['type']>(type: T): Array<Extract<ServerMessage, { type: T }>> {
    return this.inbox.filter((m): m is Extract<ServerMessage, { type: T }> => m.type === type);
  }

  last<T extends ServerMessage['type']>(type: T): Extract<ServerMessage, { type: T }> | undefined {
    return this.received(type).at(-1);
  }

  clear(): void {
    this.inbox.length = 0;
  }

  disconnect(): void {
    this.server.disconnect(this.session);
  }
}
