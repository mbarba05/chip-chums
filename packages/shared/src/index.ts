/**
 * @chip-chums/shared
 *
 * Game rules and protocol types used by BOTH the client and the server.
 * Everything in this package must be pure and deterministic: no I/O, no
 * global randomness, no clocks. That is what lets the server be the single
 * source of truth while the client reuses the exact same rules for previews
 * and animations.
 */
export const GAME_NAME = 'Chip Chums';

/** Bumped whenever the client/server message format changes incompatibly. */
export const PROTOCOL_VERSION = 2;

export * from './core/cards';
export * from './core/rng';
export * from './core/fairness';
export * from './core/verify';
export * from './core/economy';
export * from './core/sha256';
export * from './core/bar';
export * from './core/shops';
export * from './core/wardrobe';
export * from './core/food';
export * from './core/homeFood';
export * from './core/mart';
export * from './core/lottery';

export * from './poker/handEvaluator';
export * from './poker/pots';
export * as holdem from './poker/holdem';

export * as blackjack from './blackjack/blackjack';
export * as roulette from './roulette/roulette';
export * as slots from './slots/slots';
export * as wheel from './wheel/wheel';
export { WHEEL_SPIN_MS } from './wheel/wheel';
export * as plinko from './plinko/plinko';
export * as horses from './horses/horses';
export * as craps from './craps/craps';

export * from './sports/sportsbook';
export * from './protocol/messages';
export * from './protocol/views';
export * from './world/layout';
export * from './world/movement';
export * from './world/cars';
export * from './world/carMods';
export * from './world/dents';
export * from './world/aircraft';
export * from './world/roofs';
export * from './world/grass';
export * from './world/sea';
export * from './world/boats';
export * from './world/jobs';
export * from './world/mail';
export * from './world/slap';
export * from './world/weapons';
export * from './world/range';
export * from './world/paintball';
export * from './world/body';
export * from './world/moving';
export * from './world/seats';
export * from './world/pedestrians';
export * from './world/speedway';
export * from './world/cup';
export * from './world/trials';
export * from './world/racers';
export * from './world/routes';
export * from './world/lanes';
export * from './world/signals';
export * from './world/pier';
export * from './world/police';
export * from './world/missions';
export * from './world/sky';
export * from './world/downs';
export * from './world/homes';
export * from './world/mod';
