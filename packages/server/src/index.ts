import { GAME_NAME, PROTOCOL_VERSION } from '@chip-chums/shared';
import { SERVER_CONFIG } from './config';
import { GameServer } from './gameServer';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { SqliteAccountStore } from './accounts/sqliteStore';
import { startServer } from './wsServer';

mkdirSync(dirname(SERVER_CONFIG.dbPath), { recursive: true });
const game = new GameServer({
  npcs: SERVER_CONFIG.npcs,
  store: new SqliteAccountStore(SERVER_CONFIG.dbPath),
});
const server = await startServer({ game });
console.log(
  `${GAME_NAME} server listening on ws://localhost:${server.port} (protocol v${PROTOCOL_VERSION})`,
);

const shutdown = async () => {
  console.log('Shutting down...');
  await server.close();
  game.shutdown(); // save every account before exiting
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
