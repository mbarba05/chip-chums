import { GAME_NAME } from '@chip-chums/shared';
import { Game } from './game';

document.title = GAME_NAME;
new Game(document.getElementById('game')!, document.getElementById('ui')!);
