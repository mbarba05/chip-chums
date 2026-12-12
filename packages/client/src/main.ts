import { GAME_NAME } from '@chip-chums/shared';
import { Game } from './game';

document.title = GAME_NAME;
const game = new Game(document.getElementById('game')!, document.getElementById('ui')!);

// Dev builds only: a handle for poking at the game from the console and for
// browser end-to-end tests (e.g. steering the camera). Never in production.
if (import.meta.env.DEV) Object.assign(window, { chipChums: game });
