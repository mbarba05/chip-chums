/**
 * Typed WebSocket connection to the game server.
 *
 * send() only accepts valid ClientMessage shapes and on() hands each handler
 * the exact ServerMessage variant it asked for, so the compiler catches
 * protocol mistakes on both sides of the wire.
 */
import type { ClientMessage, ServerMessage } from '@chip-chums/shared';

type Handler<T extends ServerMessage['type']> = (
  message: Extract<ServerMessage, { type: T }>,
) => void;

/** Server address: VITE_SERVER_URL at build time, else the same host on port 8080. */
export function defaultServerUrl(): string {
  const configured = import.meta.env.VITE_SERVER_URL as string | undefined;
  if (configured) return configured;
  const secure = location.protocol === 'https:';
  return `${secure ? 'wss' : 'ws'}://${location.hostname || 'localhost'}:8080`;
}

export class Connection {
  private readonly handlers = new Map<string, Set<(m: ServerMessage) => void>>();
  private socket: WebSocket | undefined;
  /** Called once if the connection drops after opening. */
  onClose: ((reason: string) => void) | undefined;

  get isOpen(): boolean {
    return this.socket?.readyState === WebSocket.OPEN;
  }

  /** Open the socket. Resolves once connected; rejects if the server can't be reached. */
  connect(url = defaultServerUrl(), timeoutMs = 5000): Promise<void> {
    return new Promise((resolve, reject) => {
      const socket = new WebSocket(url);
      this.socket = socket;
      const timer = setTimeout(() => {
        socket.close();
        reject(new Error('Timed out connecting to the server'));
      }, timeoutMs);
      socket.onopen = () => {
        clearTimeout(timer);
        resolve();
      };
      socket.onerror = () => {
        clearTimeout(timer);
        reject(new Error('Could not reach the game server'));
      };
      socket.onclose = (e) => {
        if (this.socket === socket && e.wasClean !== undefined)
          this.onClose?.(e.reason || 'Disconnected');
      };
      socket.onmessage = (e) => {
        let message: ServerMessage;
        try {
          message = JSON.parse(String(e.data)) as ServerMessage;
        } catch {
          return;
        }
        this.handlers.get(message.type)?.forEach((h) => h(message));
      };
    });
  }

  send(message: ClientMessage): void {
    if (this.isOpen) this.socket!.send(JSON.stringify(message));
  }

  on<T extends ServerMessage['type']>(type: T, handler: Handler<T>): () => void {
    const set = this.handlers.get(type) ?? new Set();
    this.handlers.set(type, set);
    const h = handler as (m: ServerMessage) => void;
    set.add(h);
    return () => set.delete(h);
  }

  /** Wait for the next message of a type (or an error), e.g. after sending hello. */
  next<T extends ServerMessage['type']>(
    type: T,
    timeoutMs = 5000,
  ): Promise<Extract<ServerMessage, { type: T }>> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        cleanup();
        reject(new Error('The server did not respond'));
      }, timeoutMs);
      const offOk = this.on(type, (m) => {
        cleanup();
        resolve(m);
      });
      const offErr = this.on('error', (m) => {
        cleanup();
        reject(new Error(m.message));
      });
      const cleanup = () => {
        clearTimeout(timer);
        offOk();
        offErr();
      };
    });
  }

  close(): void {
    const socket = this.socket;
    this.socket = undefined;
    socket?.close();
  }
}
