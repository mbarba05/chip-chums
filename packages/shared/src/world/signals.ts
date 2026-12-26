/**
 * Traffic lights at the town's busier junctions. What they show is worked out from the clock
 * alone, so the server (whose drivers obey them) never has to send it.
 */
import { SIGNAL_CROSSINGS, type SignalCrossing } from './layout';

export type SignalColor = 'green' | 'amber' | 'red';

/** How long each way gets (ms): green, amber, then a moment with everybody stopped. */
export const SIGNAL_GREEN_MS = 11_000;
export const SIGNAL_AMBER_MS = 2_200;
const ALL_RED_MS = 1_300;
const TURN_MS = SIGNAL_GREEN_MS + SIGNAL_AMBER_MS + ALL_RED_MS;

/** The lights where streets meet at x, z, if there are any. */
export const signalsAt = (x: number, z: number): SignalCrossing | null =>
  SIGNAL_CROSSINGS.find((s) => Math.hypot(s.x - x, s.z - z) < 1) ?? null;

/** What the lights show traffic going along x, or along z, at `now` on the shared clock (ms). */
export function signalColor(at: SignalCrossing, along: 'x' | 'z', now: number): SignalColor {
  // Neighbors a little out of step, so the whole town doesn't stop at once.
  const cycle = TURN_MS * 2;
  const into = (((now + SIGNAL_CROSSINGS.indexOf(at) * 6700) % cycle) + cycle) % cycle;
  const mine = along === 'x' ? into : (into + TURN_MS) % cycle;
  if (mine < SIGNAL_GREEN_MS) return 'green';
  return mine < SIGNAL_GREEN_MS + SIGNAL_AMBER_MS ? 'amber' : 'red';
}
