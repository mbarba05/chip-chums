import { describe, expect, it } from 'vitest';
import { FIELD, SHIP, newGame, play, worth } from './arcadeLogic';

const still = { move: 0, fire: false };
const never = () => 1;

describe('Chip Invaders', () => {
  it('keeps the ship on the screen, and holding fire shoots at a steady rate', () => {
    const g = newGame();
    play(g, { move: 1, fire: false }, 10, never);
    expect(g.ship).toBe(FIELD.w - SHIP.half);
    const shots = play(newGame(), { move: 0, fire: true }, 1, never);
    expect(shots.filter((e) => e === 'fire')).toHaveLength(3);
  });

  it('a hit scores by row, and clearing them all brings the next wave', () => {
    const g = newGame();
    g.aliens = [{ x: g.ship, y: 240, row: 0 }];
    const events = play(g, { move: 0, fire: true }, 0.5, never);
    expect(events).toContain('hit');
    expect(events).toContain('wave');
    expect(g).toMatchObject({ score: worth(0), wave: 2, over: false });
    expect(g.aliens.length).toBeGreaterThan(20);
  });

  it('a bomb costs one life, then you’re safe for a moment; three and it’s over', () => {
    const g = newGame();
    for (const lives of [2, 1, 0]) {
      g.safe = 0;
      g.bombs = [
        { x: g.ship, y: SHIP.y - 8 },
        { x: g.ship + 2, y: SHIP.y - 8 },
      ];
      play(g, still, 0.1, never);
      expect(g.lives).toBe(lives);
    }
    expect(g.over).toBe(true);
    const { score } = g;
    expect(play(g, { move: 1, fire: true }, 1, never)).toEqual([]);
    expect(g.score).toBe(score);
  });

  it('left alone, they march down and land', () => {
    const g = newGame();
    const events = play(g, still, 600, never);
    expect(events.at(-1)).toBe('over');
    expect(g.lives).toBe(3);
  });

  it('a slow frame doesn’t let a shot skip through', () => {
    const g = newGame();
    g.aliens = [{ x: g.ship, y: 240, row: 3 }];
    g.shots = [{ x: g.ship, y: 270 }];
    expect(play(g, still, 0.6, never)).toContain('hit');
  });
});
