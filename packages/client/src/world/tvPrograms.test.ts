import { describe, expect, it } from 'vitest';
import { adsFor, lottoNumbers, playlist, setList } from './tvFun';
import { STORIES, forecast, newscast } from './tvNews';
import { CHANNELS, chefScript, dishOf } from './tvShows';
import { gameState, heat, matchup } from './tvSports';

describe('TV programs', () => {
  it('runs real shows: at least two minutes each, with ad breaks between', () => {
    for (const channel of CHANNELS) {
      const shows = channel.shows.filter((s) => !s.ad);
      expect(shows.length, channel.name).toBeGreaterThanOrEqual(2);
      for (const show of shows) expect(show.seconds, show.title).toBeGreaterThanOrEqual(120);
      expect(channel.shows.some((s) => s.ad)).toBe(true);
      const cycle = channel.shows.reduce((s, x) => s + x.seconds, 0);
      expect(cycle, channel.name).toBeGreaterThanOrEqual(7 * 60);
    }
    const titles = CHANNELS.flatMap((c) => c.shows.filter((s) => !s.ad).map((s) => s.title));
    expect(new Set(titles).size).toBe(titles.length);
  });

  it('airs a different newscast each time, with no story twice', () => {
    const a = newscast(1);
    expect(new Set(a).size).toBe(a.length);
    expect(a.length * 20).toBeLessThanOrEqual(360);
    expect(newscast(2).map((s) => s.head)).not.toEqual(a.map((s) => s.head));
    expect(STORIES.length).toBeGreaterThanOrEqual(30);
    expect(forecast(5, 0)).toEqual(forecast(5, 0));
  });

  it('plays a whole basketball game: the score only goes up, and it ends', () => {
    const [home, away] = matchup(42);
    expect(home.name).not.toBe(away.name);
    let last = [0, 0];
    for (let t = 0; t < 480; t += 1) {
      const g = gameState(42, t);
      expect(g.score[0]).toBeGreaterThanOrEqual(last[0]!);
      expect(g.score[1]).toBeGreaterThanOrEqual(last[1]!);
      last = g.score;
    }
    expect(gameState(42, 5).stage).toBe('pregame');
    expect(gameState(42, 20 + 210 + 5).stage).toBe('halftime');
    expect(gameState(42, 470).stage).toBe('final');
    // A believable final score
    expect(last[0]! + last[1]!).toBeGreaterThan(100);
    expect(gameState(42, 100).quarter).toBe(1);
    expect(gameState(42, 400).quarter).toBe(4);
  });

  it('runs snail heats with a winner each time', () => {
    const { order } = heat(3, 0);
    expect([...order].sort()).toEqual([0, 1, 2, 3]);
  });

  it('changes the playlist, jokes, lotto numbers, recipes and ads between airings', () => {
    expect(playlist(1)).not.toEqual(playlist(2));
    expect(setList(1)).not.toEqual(setList(2));
    const lotto = lottoNumbers(9);
    expect(new Set(lotto).size).toBe(6);
    for (const n of lotto) expect(n).toBeGreaterThanOrEqual(1);
    for (const n of lotto) expect(n).toBeLessThanOrEqual(49);
    const dishes = new Set(Array.from({ length: 30 }, (_, i) => dishOf(i).name));
    expect(dishes.size).toBeGreaterThan(3);
    expect(chefScript(dishOf(1)).length).toBeGreaterThanOrEqual(6);
    const [a, b] = adsFor(7);
    expect(a.head).not.toBe(b.head);
  });
});
