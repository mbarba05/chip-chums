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
export const PROTOCOL_VERSION = 1;
