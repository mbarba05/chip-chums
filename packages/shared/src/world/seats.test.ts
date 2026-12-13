import { describe, expect, it } from 'vitest';
import { CASINO_FLOOR } from './layout';
import { nearestFreeSeat, seatSpots } from './seats';

describe('table chairs', () => {
  it('has one chair per seat, spread out so the people in them never overlap', () => {
    for (const t of CASINO_FLOOR.tables) {
      const chairs = seatSpots(t);
      expect(chairs, t.id).toHaveLength(t.seats);
      for (let i = 0; i < chairs.length; i++)
        for (let j = i + 1; j < chairs.length; j++) {
          const d = Math.hypot(chairs[i]!.x - chairs[j]!.x, chairs[i]!.z - chairs[j]!.z);
          expect(d, `${t.id} chairs ${i} and ${j}`).toBeGreaterThan(1.5);
        }
    }
  });

  it('puts every chair beside its table, within reach of sitting down', () => {
    for (const t of CASINO_FLOOR.tables)
      for (const c of seatSpots(t)) {
        expect(Math.hypot(c.x - t.x, c.z - t.z), t.id).toBeLessThan(t.interactRadius);
      }
  });

  it('picks the free chair nearest you', () => {
    const t = CASINO_FLOOR.tables.find((x) => x.id === 'roulette-1')!;
    const chairs = seatSpots(t);
    const last = chairs.length - 1;
    expect(nearestFreeSeat(t, () => true, chairs[last]!)).toBe(last);
    expect(nearestFreeSeat(t, (i) => i !== last, chairs[last]!)).toBe(last - 1);
    expect(nearestFreeSeat(t, () => false, chairs[0]!)).toBe(-1);
  });
});
