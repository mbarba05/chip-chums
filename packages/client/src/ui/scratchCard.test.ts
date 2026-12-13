import { describe, expect, it } from 'vitest';
import { winningCells } from './scratchCard';

describe('scratch card', () => {
  it('lights up the three matching amounts on a winner, and nothing on a loser', () => {
    expect(winningCells([5, 10, 5, 25, 5, 10, 50, 250, 25])).toEqual([0, 2, 4]);
    expect(winningCells([5, 10, 5, 25, 50, 10, 50, 250, 25])).toEqual([]);
  });
});
