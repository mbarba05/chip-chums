import { SPRINT_SPEED, WALK_SPEED } from '@chip-chums/shared';
import { describe, expect, it } from 'vitest';
import { HIP, MANNERS, cadence, footDepth, mannerOf, strideAt } from './gait';

const phases = Array.from({ length: 64 }, (_, i) => (i / 64) * Math.PI * 2);

describe('walking', () => {
  it('stands up straight, feet flat, when still', () => {
    const still = strideAt(1, 0);
    expect(still.lift).toBeCloseTo(0);
    for (const l of still.legs) for (const angle of Object.values(l)) expect(angle).toBeCloseTo(0);
  });

  it.each([1.5, WALK_SPEED, SPRINT_SPEED])(
    'never sinks a foot into the ground at speed %d',
    (v) => {
      for (const p of phases) {
        const { legs, lift } = strideAt(p, v);
        for (const l of legs) expect(HIP + lift - footDepth(l)).toBeGreaterThan(-1e-6);
      }
    },
  );

  it('keeps a foot down all the way through a stroll', () => {
    for (const p of phases) {
      const { legs, lift } = strideAt(p, 1.5);
      expect(HIP + lift - Math.max(...legs.map(footDepth))).toBeCloseTo(0);
    }
  });

  it('only bends knees and elbows the way they go', () => {
    for (const v of [1.5, WALK_SPEED, SPRINT_SPEED])
      for (const p of phases) {
        const { legs, elbows } = strideAt(p, v);
        for (const l of legs) expect(l.knee).toBeGreaterThanOrEqual(0);
        for (const e of elbows) expect(e).toBeLessThan(0);
      }
  });

  it('moves smoothly from one frame to the next', () => {
    for (const v of [1.5, WALK_SPEED, SPRINT_SPEED])
      for (const p of phases) {
        const a = strideAt(p, v);
        const b = strideAt(p + cadence(v) / 60, v);
        expect(Math.abs(a.lift - b.lift)).toBeLessThan(0.08);
        for (const i of [0, 1] as const)
          for (const joint of ['hip', 'knee', 'ankle'] as const)
            expect(Math.abs(a.legs[i][joint] - b.legs[i][joint])).toBeLessThan(0.6);
      }
  });

  it.each(Object.entries(MANNERS))('keeps its feet on the ground in a %s walk too', (_, manner) => {
    for (const p of phases)
      for (const v of [1.5, 3.6]) {
        const { legs, lift, elbows } = strideAt(p, v, manner);
        for (const l of legs) {
          expect(HIP + lift - footDepth(l)).toBeGreaterThan(-1e-6);
          expect(l.knee).toBeGreaterThanOrEqual(0);
        }
        for (const e of elbows) expect(e).toBeLessThan(0);
      }
  });

  it('gives different critters different walks, and each always the same one', () => {
    const who = Array.from({ length: 60 }, (_, i) => 'critter-' + i);
    expect(mannerOf(who[0]!)).toEqual(mannerOf(who[0]!));
    const rhythms = new Set(who.map((w) => cadence(1.5, mannerOf(w)).toFixed(2)));
    expect(rhythms.size).toBeGreaterThan(25);
  });
});
