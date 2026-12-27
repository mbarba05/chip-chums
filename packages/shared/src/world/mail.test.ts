import { describe, expect, it } from 'vitest';
import { CASINO_FLOOR, HOUSES } from './layout';
import {
  MAILBOXES,
  MAILBOX_REACH,
  MAIL_MAX_BONUS,
  MAIL_ROUND,
  mailBonus,
  mailPar,
  mailboxFor,
  pickRound,
  roundLength,
} from './mail';
import { isWalkable } from './movement';

describe('mailboxes', () => {
  it('stands one by every house, between its door and the street, a step up the path', () => {
    expect(MAILBOXES).toHaveLength(HOUSES.length);
    for (const h of HOUSES) {
      const box = mailboxFor(h.id)!;
      const deep = Math.hypot(h.door.x - h.gate.x, h.door.z - h.gate.z);
      const step = {
        x: h.gate.x + ((h.door.x - h.gate.x) / deep) * 1.3,
        z: h.gate.z + ((h.door.z - h.gate.z) / deep) * 1.3,
      };
      expect(Math.hypot(box.x - step.x, box.z - step.z), h.id).toBeLessThan(MAILBOX_REACH - 0.3);
      expect(isWalkable(CASINO_FLOOR, step.x, step.z), h.id).toBe(true);
      // On the other side of the path from the garage, so it's never in the driveway.
      const { door } = h.garage;
      expect(Math.hypot(box.x - door.x, box.z - door.z), h.id).toBeGreaterThan(4);
    }
  });

  it('has a different address on every house', () => {
    const addresses = MAILBOXES.map((m) => m.address);
    expect(new Set(addresses).size).toBe(addresses.length);
    expect(mailboxFor('house-1')!.address).toMatch(/^1 (Maple Ln|Oak St|Birch Ln)$/);
  });
});

describe('a round of letters', () => {
  const seq = (...xs: number[]) => {
    let i = 0;
    return (n: number) => xs[i++ % xs.length]! % n;
  };

  it('goes to different houses, never the one you are at', () => {
    for (let k = 0; k < 40; k++) {
      const round = pickRound((n) => Math.floor(Math.random() * n), MAIL_ROUND, 'house-3');
      expect(round).toHaveLength(MAIL_ROUND);
      expect(new Set(round).size).toBe(MAIL_ROUND);
      expect(round).not.toContain('house-3');
    }
    // Deterministic with a fixed picker.
    expect(pickRound(seq(0, 0, 0))).toEqual(pickRound(seq(0, 0, 0)));
  });

  it('measures the way round nearest-first, and gives longer rounds more par', () => {
    const from = { x: 0, z: 0 };
    expect(
      roundLength(from, [
        { x: 0, z: 10 },
        { x: 0, z: 5 },
      ]),
    ).toBe(10);
    expect(roundLength(from, [])).toBe(0);
    // Round the block, not as the crow flies.
    expect(roundLength(from, [{ x: 3, z: 4 }])).toBe(7);
    const near = mailPar(from, [{ x: 0, z: 10 }]);
    const far = mailPar(from, [{ x: 0, z: 100 }]);
    expect(far).toBeGreaterThan(near);
  });

  it('pays the whole bonus within par, then less the later it is, never below nothing', () => {
    expect(mailBonus(10_000, 60_000)).toBe(MAIL_MAX_BONUS);
    expect(mailBonus(60_000, 60_000)).toBe(MAIL_MAX_BONUS);
    expect(mailBonus(70_000, 60_000)).toBe(MAIL_MAX_BONUS - 5);
    expect(mailBonus(600_000, 60_000)).toBe(0);
  });
});
