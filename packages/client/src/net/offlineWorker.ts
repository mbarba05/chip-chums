/**
 * Web Worker that hosts the game server for offline play. It's the real
 * GameServer (see packages/server/src/offline.ts) running off the main thread,
 * so NPC thinking and table timers never stall rendering.
 */
import { createOfflineServer, type OfflineServer } from '@chip-chums/server/offline';
import type { FromWorker, ToWorker } from './offlineProtocol';

const post = (m: FromWorker) => self.postMessage(m);
let server: OfflineServer | undefined;
let link: ReturnType<OfflineServer['connect']> | undefined;

self.onmessage = (e: MessageEvent<ToWorker>) => {
  const m = e.data;
  if (m.type === 'start' && !server) {
    server = createOfflineServer(m.snapshot, (snapshot) => post({ type: 'save', snapshot }));
    link = server.connect({
      send: (text) => post({ type: 'message', text }),
      close: (code = 1000, reason = '') => post({ type: 'close', code, reason }),
    });
  } else if (m.type === 'message') {
    link?.receive(m.text);
  } else if (m.type === 'stop') {
    link?.disconnect();
    server?.stop(); // saves, which posts one last snapshot
    server = link = undefined;
  }
};
