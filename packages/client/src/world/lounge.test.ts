import { CASINO_FLOOR } from '@chip-chums/shared';
import { describe, expect, it } from 'vitest';
import { areaInteractions, findNearest } from './interactions';
import { couchGroups } from './lounge';
import { SHOWS, SHOW_SECONDS, scheduleAt } from './tvChannel';

describe('the lounge', () => {
  it('groups couch seats into couches', () => {
    const groups = couchGroups(CASINO_FLOOR.seats);
    expect(groups).toHaveLength(4); // two in each lounge
    for (const g of groups) expect(g).toHaveLength(2);
  });

  it('rotates through every show, in order, forever', () => {
    expect(scheduleAt(0, SHOWS.length)).toEqual({ index: 0, t: 0 });
    expect(scheduleAt(SHOW_SECONDS + 1, SHOWS.length)).toEqual({ index: 1, t: 1 });
    expect(scheduleAt(SHOW_SECONDS * SHOWS.length, SHOWS.length).index).toBe(0);
    expect(new Set(SHOWS.map((s) => s.title)).size).toBe(SHOWS.length);
  });

  it('offers "sit" right behind a stool, but "order a drink" at the counter between stools', () => {
    const points = areaInteractions(CASINO_FLOOR);
    const stools = CASINO_FLOOR.seats.filter((s) => s.kind === 'stool');
    const s = stools[0]!;
    const behind = { x: s.x - Math.sin(s.rotY) * 0.9, z: s.z - Math.cos(s.rotY) * 0.9 };
    expect(findNearest(points, behind.x, behind.z)?.kind).toBe('seat');
    // Halfway between the two middle stools, a step back from the counter
    const [b, c] = [stools[1]!, stools[2]!];
    const mid = {
      x: (b.x + c.x) / 2 - Math.sin(b.rotY) * 0.9,
      z: (b.z + c.z) / 2 - Math.cos(b.rotY) * 0.9,
    };
    expect(findNearest(points, mid.x, mid.z)?.kind).toBe('bar');
  });
});
