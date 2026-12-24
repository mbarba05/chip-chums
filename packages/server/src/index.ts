import { GAME_NAME, PROTOCOL_VERSION } from '@chip-chums/shared';
import { SERVER_CONFIG } from './config';
import { GameServer } from './gameServer';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { SqliteAccountStore } from './accounts/sqliteStore';
import { oddsApiFeed } from './sports/oddsApi';
import { modAccounts } from './mods';
import { startServer } from './wsServer';

mkdirSync(dirname(SERVER_CONFIG.dbPath), { recursive: true });
const game = new GameServer({
  npcs: SERVER_CONFIG.npcs,
  store: new SqliteAccountStore(SERVER_CONFIG.dbPath),
  // Who gets the mod menu: account ids, set in packages/server/.env (not in git).
  mods: modAccounts(process.env.MOD_ACCOUNTS),
  // The sportsbook's real games and odds: only with a key (the-odds-api.com, free plan).
  sportsFeed: process.env.ODDS_API_KEY ? oddsApiFeed(process.env.ODDS_API_KEY) : null,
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
