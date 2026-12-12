/** A hop: how long it lasts and how high it goes. Only for show, like an emote. */
export const JUMP_SECONDS = 0.55;
export const JUMP_HEIGHT = 1.1;

/** Height above the ground `elapsed` seconds into a jump (0 once it's over). */
export function jumpOffset(elapsed: number): number {
  if (elapsed < 0 || elapsed >= JUMP_SECONDS) return 0;
  const t = elapsed / JUMP_SECONDS;
  return 4 * JUMP_HEIGHT * t * (1 - t);
}
