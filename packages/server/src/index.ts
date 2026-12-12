import { GAME_NAME, PROTOCOL_VERSION } from '@chip-chums/shared';
import { SERVER_CONFIG } from './config';
import { GameServer } from './gameServer';
import { startServer } from './wsServer';

const server = await startServer({ game: new GameServer({ npcs: SERVER_CONFIG.npcs }) });
console.log(
  `${GAME_NAME} server listening on ws://localhost:${server.port} (protocol v${PROTOCOL_VERSION})`,
);

const shutdown = async () => {
  console.log('Shutting down...');
  await server.close();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
