import { createRng, slots } from '@chip-chums/shared';

const { REEL_STRIP, spinReels } = slots;
import { describe, expect, it } from 'vitest';
import { REEL_COPIES, payTable, reelOffset, reelSymbols } from './slotsLogic';

describe('reel geometry', () => {
  it('shows exactly the server’s 3×3 window at the stop position', () => {
    const symbols = reelSymbols();
    const rowPx = 10;
    for (let seed = 0; seed < 50; seed++) {
      const spin = spinReels(createRng(`s${seed}`));
      spin.stops.forEach((stop, reel) => {
        for (const copy of [0, REEL_COPIES - 1]) {
          // reelSymbols() has one extra symbol on top, so shift by one row.
          const top = -reelOffset(stop, copy, rowPx) / rowPx + 1;
          const shown = [0, 1, 2].map((r) => symbols[top + r]);
          expect(shown).toEqual(spin.window.map((row) => row[reel]));
        }
      });
    }
  });

  it('pads both ends so every stop has rows above and below', () => {
    expect(reelSymbols().length).toBe(REEL_COPIES * REEL_STRIP.length + 2);
  });

  it('lists the jackpot first', () => {
    expect(payTable()[0]).toEqual(['🐻🐻🐻', 300]);
    expect(payTable().at(-1)![1]).toBe(2);
  });
});
