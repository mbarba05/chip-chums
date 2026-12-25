import { describe, expect, it } from 'vitest';
import { LapRecorder, ghostAt, loadGhost, saveGhost } from './ghostLap';

function store() {
  const kept = new Map<string, string>();
  return {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
  };
}

describe('ghost laps', () => {
  it('drives a lap again just as it was driven', () => {
    const recorder = new LapRecorder();
    for (let ms = 0; ms <= 2000; ms += 16) recorder.add(ms, { x: ms / 50, z: 3, rotY: 1 });
    const ghost = recorder.finish(2000, 'sedan')!;
    for (const ms of [0, 555, 1200, 1900]) {
      const p = ghostAt(ghost, ms);
      expect(Math.abs(p.x - ms / 50)).toBeLessThan(0.4);
      expect(p).toMatchObject({ z: 3, rotY: 1 });
    }
    // Past the end, it waits there.
    expect(ghostAt(ghost, 99_999).x).toBeCloseTo(40, 0);
    // And the next lap starts clean.
    expect(recorder.finish(2000, 'sedan')).toBeNull();
  });

  it('turns the short way round', () => {
    const p = ghostAt({ ms: 100, model: 'sedan', path: [0, 0, 3.1, 0, 0, -3.1] }, 50);
    expect(Math.abs(p.rotY)).toBeGreaterThan(3.1);
  });

  it('is kept for next time, and ignored if it’s been garbled', () => {
    const storage = store();
    expect(loadGhost('oval', storage)).toBeNull();
    const ghost = { ms: 5000, model: 'sedan' as const, path: [0, 0, 0, 1, 1, 0] };
    saveGhost('oval', ghost, storage);
    expect(loadGhost('oval', storage)).toEqual(ghost);
    expect(loadGhost('dirt', storage)).toBeNull();
    storage.setItem('chipChums.ghost.oval', '{"ms":1,"model":"tank","path":[1]}');
    expect(loadGhost('oval', storage)).toBeNull();
    storage.setItem('chipChums.ghost.oval', 'nonsense');
    expect(loadGhost('oval', storage)).toBeNull();
  });
});
