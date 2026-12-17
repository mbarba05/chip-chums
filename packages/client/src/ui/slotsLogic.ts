/** Reel geometry and labels for the slot machine screen. */
import { slots } from '@chip-chums/shared';

type SlotSymbol = slots.SlotSymbol;
const { REEL_STRIP, THREE_OF_A_KIND, TWO_CHERRIES } = slots;

export const SYMBOL_ICONS: Readonly<Record<SlotSymbol, string>> = {
  cherry: '🍒',
  lemon: '🍋',
  bell: '🔔',
  star: '⭐',
  seven: '7',
  chum: '🐻',
};

/** Copies of the strip stacked in each reel, so it can spin a few full turns. */
export const REEL_COPIES = 5;

/** When each reel stops after pressing Spin, in ms (staggered left to right). */
export const REEL_STOP_MS = [900, 1250, 1600] as const;

/**
 * The CSS translateY for a reel showing `stop` in the middle row (the pay line) of a
 * 3-row window, using copy `copy` of the strip. The window's top row is stop − 1, which
 * is element copy × strip + stop of reelSymbols() (its first element is the extra one).
 */
export function reelOffset(stop: number, copy: number, rowPx: number): number {
  return -((copy * REEL_STRIP.length + stop) * rowPx);
}

/** The symbols stacked in one reel element, top to bottom. */
export function reelSymbols(): SlotSymbol[] {
  // One extra symbol at each end, so the window always has a row above and below.
  return [
    REEL_STRIP.at(-1)!,
    ...Array.from({ length: REEL_COPIES }, () => REEL_STRIP).flat(),
    REEL_STRIP[0]!,
  ];
}

/** The pay table, best first: [symbols, multiplier]. */
export function payTable(): Array<[string, number]> {
  const rows = (Object.entries(THREE_OF_A_KIND) as Array<[SlotSymbol, number]>)
    .sort((a, b) => b[1] - a[1])
    .map(([s, m]): [string, number] => [SYMBOL_ICONS[s].repeat(3), m]);
  return [...rows, [`${SYMBOL_ICONS.cherry.repeat(2)} any`, TWO_CHERRIES]];
}
