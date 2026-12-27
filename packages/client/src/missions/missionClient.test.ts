import { describe, expect, it } from 'vitest';
import { countdown, objective } from './missionClient';

describe('the mission card', () => {
  it('tells you to lose the police before anything’s handed over', () => {
    expect(objective({ id: 'wheels', step: 'deliver', model: 'sedan' }, 2)[0]).toMatch(/police/);
    expect(objective({ id: 'wheels', step: 'deliver', model: 'sedan' }, 0)[0]).toMatch(/Slick/);
    expect(objective({ id: 'bank', step: 'back', bags: 3 }, 0)[1]).toMatch('900');
  });

  it('lets you take the cheese to the boat with the police after you', () => {
    const m = { id: 'smuggle', step: 'run', worth: 640 } as const;
    expect(objective(m, 3)[0]).toMatch(/boat/);
    expect(objective(m, 3)[1]).toMatch('640');
  });

  it('says when who you’re after has gone indoors', () => {
    const m = { id: 'lesson', step: 'find', townie: { id: 'townie-1', name: 'Pip' } } as const;
    expect(objective(m, 0, true)[0]).toMatch('Pip');
    expect(objective(m, 0, false)[1]).toMatch(/indoors/);
  });

  it('counts down in minutes and seconds, and stops at nothing', () => {
    expect(countdown(65_000)).toBe('1:05');
    expect(countdown(900)).toBe('0:01');
    expect(countdown(-5)).toBe('0:00');
  });
});
