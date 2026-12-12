/**
 * The game server for offline play, with no network.
 *
 * The client runs this inside a Web Worker. The worker relays messages to the
 * page, and the server is the very same GameServer the online version uses:
 * same rules, same validation, same NPC patrons. The only difference is
 * storage. Accounts live in memory, and every save is handed to `onSave` as a
 * JSON snapshot for the page to keep in localStorage.
 */
import { MemoryAccountStore, type MemorySnapshot } from './accounts/memoryStore';
import { SERVER_CONFIG } from './config';
import { GameServer } from './gameServer';
import type { Transport } from './session';

export type { MemorySnapshot } from './accounts/memoryStore';

export interface OfflineServer {
  /** Connect the (single) local player. Returns its message entry point. */
  connect(transport: Transport): { receive(text: string): void; disconnect(): void };
  /** Save everything and stop ticking. */
  stop(): void;
}

export function createOfflineServer(
  snapshot: MemorySnapshot | null,
  onSave: (snapshot: MemorySnapshot) => void,
): OfflineServer {
  const game = new GameServer({ npcs: true, store: new MemoryAccountStore(snapshot, onSave) });
  const ticker = setInterval(() => game.tick(), 1000 / SERVER_CONFIG.tickRate);
  return {
    connect(transport) {
      const session = game.connect(transport);
      return {
        receive: (text) => game.receive(session, text),
        disconnect: () => game.disconnect(session),
      };
    },
    stop() {
      clearInterval(ticker);
      game.shutdown();
    },
  };
}
