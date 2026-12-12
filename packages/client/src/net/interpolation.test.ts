import { describe, expect, it } from 'vitest';
import { SnapshotBuffer, lerpAngle } from './interpolation';

describe('lerpAngle', () => {
  it('takes the short way around the circle', () => {
    const mid = lerpAngle(Math.PI - 0.1, -Math.PI + 0.1, 0.5);
    expect(Math.abs(Math.abs(mid) - Math.PI)).toBeLessThan(1e-9);
  });
});

describe('SnapshotBuffer', () => {
  it('returns nothing before any snapshot arrives', () => {
    expect(new SnapshotBuffer().sample(1000)).toBeUndefined();
  });

  it('blends between the snapshots around the delayed render time', () => {
    const buf = new SnapshotBuffer();
    buf.push({ t: 1000, x: 0, z: 0, rotY: 0 });
    buf.push({ t: 1100, x: 1, z: 0, rotY: 0 });
    const pose = buf.sample(1150, 100); // render time 1050: halfway
    expect(pose?.x).toBeCloseTo(0.5);
    expect(pose?.speed).toBeCloseTo(10); // 1 unit per 0.1s
  });

  it('holds the latest position (and stops walking) when snapshots stop', () => {
    const buf = new SnapshotBuffer();
    buf.push({ t: 1000, x: 0, z: 0, rotY: 0 });
    buf.push({ t: 1100, x: 2, z: 0, rotY: 0 });
    const pose = buf.sample(5000, 100);
    expect(pose).toMatchObject({ x: 2, speed: 0 });
  });

  it('ignores out-of-order snapshots', () => {
    const buf = new SnapshotBuffer();
    buf.push({ t: 1000, x: 0, z: 0, rotY: 0 });
    buf.push({ t: 1100, x: 1, z: 0, rotY: 0 });
    buf.push({ t: 1050, x: 99, z: 0, rotY: 0 });
    expect(buf.sample(1175, 100)?.x).toBeCloseTo(0.75);
  });

  it('snaps to a reset position', () => {
    const buf = new SnapshotBuffer();
    buf.push({ t: 1000, x: 0, z: 0, rotY: 0 });
    buf.reset({ t: 1001, x: 5, z: 5, rotY: 1 });
    expect(buf.sample(2000)).toMatchObject({ x: 5, z: 5, speed: 0 });
  });
});
