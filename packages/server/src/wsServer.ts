import { WebSocket, WebSocketServer } from 'ws';
import { SERVER_CONFIG } from './config';
import { GameServer } from './gameServer';

export interface RunningServer {
  port: number;
  game: GameServer;
  close(): Promise<void>;
}

/** Start the WebSocket transport around a GameServer. Use port 0 for a random free port. */
export function startServer(
  options: { port?: number; game?: GameServer } = {},
): Promise<RunningServer> {
  const game = options.game ?? new GameServer();
  const wss = new WebSocketServer({
    port: options.port ?? SERVER_CONFIG.port,
    maxPayload: SERVER_CONFIG.maxPayloadBytes,
  });
  const alive = new WeakMap<WebSocket, boolean>();

  wss.on('connection', (ws) => {
    alive.set(ws, true);
    ws.on('pong', () => alive.set(ws, true));

    const session = game.connect({
      send: (text) => {
        if (ws.readyState === WebSocket.OPEN) ws.send(text);
      },
      close: (code, reason) => ws.close(code, reason),
    });

    ws.on('message', (data, isBinary) => {
      if (isBinary) return ws.close(1003, 'text messages only');
      game.receive(session, data.toString());
    });
    ws.on('close', () => game.disconnect(session));
    ws.on('error', () => ws.terminate());
  });

  // Fixed-rate game tick: position broadcasts, turn timers, cleanup.
  const ticker = setInterval(() => game.tick(), 1000 / SERVER_CONFIG.tickRate);

  // Heartbeat: drop connections that stop answering pings (e.g. a closed laptop).
  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!alive.get(ws)) {
        ws.terminate();
        continue;
      }
      alive.set(ws, false);
      ws.ping();
    }
  }, SERVER_CONFIG.heartbeatSeconds * 1000);

  return new Promise((resolve) => {
    wss.on('listening', () => {
      const address = wss.address();
      resolve({
        port: address !== null && typeof address === 'object' ? address.port : Number(address),
        game,
        close: () =>
          new Promise<void>((done) => {
            clearInterval(ticker);
            clearInterval(heartbeat);
            for (const ws of wss.clients) ws.terminate();
            wss.close(() => done());
          }),
      });
    });
  });
}
