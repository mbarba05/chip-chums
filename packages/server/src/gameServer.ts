import { randomUUID } from 'node:crypto';
import {
  PROTOCOL_VERSION,
  parseClientMessage,
  type ClientMessage,
  type ErrorCode,
} from '@chip-chums/shared';
import { SERVER_CONFIG } from './config';
import { Session, type Transport } from './session';

export interface GameServerOptions {
  /** Clock in milliseconds; injectable so tests can control time. */
  now?: () => number;
  /** ID generator; injectable for readable test output. */
  newId?: () => string;
  startingChips?: number;
}

/**
 * The authoritative game server, independent of any network library.
 *
 * The transport layer (see wsServer.ts) calls connect / receive / disconnect
 * and tick; everything else (validation, lobbies, games) happens here. Keeping
 * sockets out of this class means almost all server behaviour can be unit
 * tested with fake transports and a fake clock.
 */
export class GameServer {
  readonly sessions = new Map<string, Session>();
  protected readonly now: () => number;
  private readonly newId: () => string;
  private readonly startingChips: number;

  constructor(options: GameServerOptions = {}) {
    this.now = options.now ?? Date.now;
    this.newId = options.newId ?? randomUUID;
    this.startingChips = options.startingChips ?? SERVER_CONFIG.startingChips;
  }

  connect(transport: Transport): Session {
    const session = new Session(this.newId(), this.startingChips, transport);
    this.sessions.set(session.id, session);
    return session;
  }

  disconnect(session: Session): void {
    this.sessions.delete(session.id);
  }

  /** Handle one raw message from a client. Never throws. */
  receive(session: Session, raw: string): void {
    const parsed = parseClientMessage(raw);
    if (!parsed.ok) return this.fail(session, 'bad_message', parsed.error);
    const message = parsed.message;

    if (message.type === 'hello') return this.onHello(session, message);
    if (message.type === 'ping') {
      return session.send({ type: 'pong', t: message.t, serverTime: this.now() });
    }
    if (!session.ready) return this.fail(session, 'not_ready', 'Say hello first');

    try {
      this.handle(session, message);
    } catch (error) {
      // A bug in one handler must never take down the server for everyone.
      console.error('Unhandled error while processing', message.type, error);
      this.fail(session, 'bad_message', 'Something went wrong handling that message');
    }
  }

  /** Called on a fixed interval by the transport layer. */
  tick(): void {}

  /** Route a validated message from a ready player. Extended as features are added. */
  protected handle(session: Session, message: ClientMessage): void {
    this.fail(session, 'bad_message', `Unsupported message: ${message.type}`);
  }

  protected fail(session: Session, code: ErrorCode, message: string): void {
    session.send({ type: 'error', code, message });
  }

  private onHello(session: Session, message: Extract<ClientMessage, { type: 'hello' }>): void {
    if (message.protocol !== PROTOCOL_VERSION) {
      this.fail(
        session,
        'protocol_mismatch',
        `Client protocol ${message.protocol} does not match server protocol ${PROTOCOL_VERSION}. Please update the game.`,
      );
      return session.close(4000, 'protocol mismatch');
    }
    if (session.ready) return this.fail(session, 'bad_message', 'Already said hello');
    session.name = message.name;
    session.avatar = message.avatar;
    session.send({
      type: 'welcome',
      playerId: session.id,
      chips: session.chips,
      protocol: PROTOCOL_VERSION,
    });
  }
}
