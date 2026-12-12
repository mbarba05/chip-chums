/**
 * Typed connection to the game server: a WebSocket for online play, or the
 * offline server's Web Worker. The rest of the client can't tell them apart.
 *
 * send() only accepts valid ClientMessage shapes and on() hands each handler
 * the exact ServerMessage variant it asked for, so the compiler catches
 * protocol mistakes on both sides of the wire.
 */
import type { ClientMessage, ServerMessage } from '@chip-chums/shared';
import type { MemorySnapshot } from '@chip-chums/server/offline';
import type { FromWorker, ToWorker } from './offlineProtocol';

/** Where offline play keeps its save (the whole offline account store). */
const OFFLINE_SAVE_KEY = 'chipchums.offlineSave';

/** The raw pipe under a Connection. */
interface Link {
  send(text: string): void;
  close(): void;
}

type Handler<T extends ServerMessage['type']> = (
  message: Extract<ServerMessage, { type: T }>,
) => void;

const configuredUrl = (import.meta.env.VITE_SERVER_URL as string | undefined) || undefined;

/**
 * Whether this build has an online server. A dev build or a page served from
 * this machine assumes a local server on port 8080. A deployed build without
 * VITE_SERVER_URL (e.g. GitHub Pages before a server is hosted) is offline only.
 */
export function onlineAvailable(): boolean {
  if (configuredUrl) return true;
  return import.meta.env.DEV || ['localhost', '127.0.0.1'].includes(location.hostname);
}

/** Server address: VITE_SERVER_URL at build time, else the same host on port 8080. */
export function defaultServerUrl(): string {
  if (configuredUrl) return configuredUrl;
  const secure = location.protocol === 'https:';
  return `${secure ? 'wss' : 'ws'}://${location.hostname || 'localhost'}:8080`;
}

export class Connection {
  private readonly handlers = new Map<string, Set<(m: ServerMessage) => void>>();
  private link: Link | undefined;
  private open = false;
  /** True when talking to the in-browser offline server. */
  offline = false;
  /** Called once if the connection drops after opening. */
  onClose: ((reason: string) => void) | undefined;

  get isOpen(): boolean {
    return this.open;
  }

  private dispatch(text: string): void {
    let message: ServerMessage;
    try {
      message = JSON.parse(text) as ServerMessage;
    } catch {
      return;
    }
    this.handlers.get(message.type)?.forEach((h) => h(message));
  }

  private dropped(link: Link, reason: string): void {
    if (this.link !== link) return;
    this.open = false;
    this.onClose?.(reason);
  }

  /**
   * Start the offline server in a Web Worker and connect to it. It's the same
   * game server code as online, with NPC patrons; progress is saved in this
   * browser.
   */
  connectOffline(): Promise<void> {
    const worker = new Worker(new URL('./offlineWorker.ts', import.meta.url), { type: 'module' });
    const post = (m: ToWorker) => worker.postMessage(m);
    const link: Link = {
      send: (text) => post({ type: 'message', text }),
      close: () => {
        post({ type: 'stop' });
        // Give the worker a moment to post its final save, then end it.
        setTimeout(() => worker.terminate(), 500);
      },
    };
    worker.onmessage = (e: MessageEvent<FromWorker>) => {
      const m = e.data;
      if (m.type === 'message') this.dispatch(m.text);
      else if (m.type === 'save') saveOffline(m.snapshot);
      else if (m.type === 'close') this.dropped(link, m.reason || 'Disconnected');
    };
    worker.onerror = (e) => {
      console.error('Offline server crashed:', e.message);
      this.dropped(link, 'The offline server stopped unexpectedly');
    };
    this.link = link;
    this.offline = true;
    this.open = true;
    post({ type: 'start', snapshot: loadOffline() });
    return Promise.resolve();
  }

  /** Open the socket. Resolves once connected; rejects if the server can't be reached. */
  connect(url = defaultServerUrl(), timeoutMs = 5000): Promise<void> {
    return new Promise((resolve, reject) => {
      const socket = new WebSocket(url);
      const link: Link = {
        send: (text) => {
          if (socket.readyState === WebSocket.OPEN) socket.send(text);
        },
        close: () => socket.close(),
      };
      this.link = link;
      this.offline = false;
      const timer = setTimeout(() => {
        socket.close();
        reject(new Error('Timed out connecting to the server'));
      }, timeoutMs);
      socket.onopen = () => {
        clearTimeout(timer);
        this.open = true;
        resolve();
      };
      socket.onerror = () => {
        clearTimeout(timer);
        reject(new Error('Could not reach the game server'));
      };
      socket.onclose = (e) => this.dropped(link, e.reason || 'Disconnected');
      socket.onmessage = (e) => this.dispatch(String(e.data));
    });
  }

  send(message: ClientMessage): void {
    if (this.open) this.link?.send(JSON.stringify(message));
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
    const link = this.link;
    this.link = undefined;
    this.open = false;
    link?.close();
  }
}

function loadOffline(): MemorySnapshot | null {
  try {
    return JSON.parse(localStorage.getItem(OFFLINE_SAVE_KEY) ?? 'null') as MemorySnapshot | null;
  } catch {
    return null;
  }
}

function saveOffline(snapshot: MemorySnapshot): void {
  try {
    localStorage.setItem(OFFLINE_SAVE_KEY, JSON.stringify(snapshot));
  } catch {
    // Storage full or blocked: offline progress lasts for this visit only.
  }
}
