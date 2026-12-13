import { CASINO_FLOOR } from '@chip-chums/shared';
import { describe, expect, it } from 'vitest';
import { areaInteractions, findNearest, tvInteractions } from './interactions';
import { couchGroups } from './lounge';
import { scheduleAt, startingChannel } from './tvChannel';
import { CHANNELS } from './tvShows';

describe('the lounge', () => {
  it('groups couch seats into couches', () => {
    const groups = couchGroups(CASINO_FLOOR.seats);
    expect(groups).toHaveLength(6); // two in each lounge, two on the balcony
    for (const g of groups) expect(g).toHaveLength(2);
  });

  it('rotates through every show, in order, a new episode each time round', () => {
    const lineup = [{ seconds: 100 }, { seconds: 30 }, { seconds: 200 }];
    expect(scheduleAt(0, lineup)).toEqual({ index: 0, t: 0, episode: 0 });
    expect(scheduleAt(101, lineup)).toEqual({ index: 1, t: 1, episode: 0 });
    expect(scheduleAt(140, lineup)).toEqual({ index: 2, t: 10, episode: 0 });
    expect(scheduleAt(330 + 5, lineup)).toEqual({ index: 0, t: 5, episode: 1 });
  });

  it('has several channels, each with its own shows', () => {
    expect(CHANNELS.length).toBeGreaterThanOrEqual(5);
    expect(new Set(CHANNELS.map((c) => c.name)).size).toBe(CHANNELS.length);
    const titles = CHANNELS.flatMap((c) => c.shows.filter((s) => !s.ad).map((s) => s.title));
    expect(new Set(titles).size).toBe(titles.length);
    for (const channel of CHANNELS) expect(channel.shows.length).toBeGreaterThan(0);
  });

  it('starts every TV in the casino on a different channel', () => {
    const starts = CASINO_FLOOR.tvs.map((_, i) => startingChannel(i));
    expect(new Set(starts).size).toBe(CASINO_FLOOR.tvs.length);
  });

  it('lets you walk up to every TV and change its channel there', () => {
    const points = tvInteractions(CASINO_FLOOR);
    expect(points.map((p) => p.id).sort()).toEqual(CASINO_FLOOR.tvs.map((t) => t.id).sort());
    const all = areaInteractions(CASINO_FLOOR);
    for (const p of points) {
      const tv = CASINO_FLOOR.tvs.find((t) => t.id === p.id)!;
      // In front of the screen, on its floor, a few steps from the wall
      const out = (p.x - tv.x) * Math.sin(tv.rotY) + (p.z - tv.z) * Math.cos(tv.rotY);
      expect(out, p.id).toBeGreaterThan(1.5);
      expect(out, p.id).toBeLessThan(7.5);
      expect(p.level).toBe(tv.level ?? 0);
      // Standing right there offers it
      expect(findNearest(all, p.x, p.z, p.level)?.id, p.id).toBe(p.id);
    }
    // Not from across the room
    const lounge = points.find((p) => p.id === 'tv-lounge')!;
    expect(findNearest(points, lounge.x, lounge.z + 6, 0)).toBeUndefined();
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
