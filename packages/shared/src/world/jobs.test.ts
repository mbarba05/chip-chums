import { describe, expect, it } from 'vitest';
import { CAR_MODELS, onRoad } from './cars';
import { ROAD } from './layout';
import {
  VALET_BAYS,
  VALET_CURBS,
  VALET_DENT,
  VALET_MAX_TIP,
  VALET_PAR_MS,
  atValetCurb,
  bayAt,
  valetTip,
} from './jobs';

const longest = Math.max(...Object.values(CAR_MODELS).map((m) => m.length));

describe('the valet lot', () => {
  it('has room in every bay, and at the curb, for the longest car', () => {
    for (const b of [...VALET_BAYS, ...VALET_CURBS]) expect(onRoad(b, longest)).toBe(true);
  });

  it('can be driven into, from the street straight back into every bay', () => {
    for (const b of VALET_BAYS)
      for (let z = ROAD.minZ + 1.3; z >= b.z; z -= 0.25)
        expect(onRoad({ x: b.x, z, rotY: Math.PI }, longest), `bay ${b.number} at z ${z}`).toBe(
          true,
        );
  });

  it('knows a car parked straight in a bay, either way round, and not one parked askew', () => {
    const b = VALET_BAYS[1]!;
    expect(bayAt(b)?.number).toBe(2);
    expect(bayAt({ ...b, rotY: 0, x: b.x + 0.5 })?.number).toBe(2);
    expect(bayAt({ ...b, rotY: Math.PI / 2 })).toBeUndefined();
    expect(bayAt({ ...b, x: b.x + 1.6 })).toBeUndefined();
  });

  it('knows a car pulled up at the curb', () => {
    expect(atValetCurb(VALET_CURBS[0]!)).toBe(true);
    expect(atValetCurb({ ...VALET_CURBS[0]!, rotY: 0 })).toBe(false);
    expect(atValetCurb({ ...VALET_CURBS[0]!, x: VALET_CURBS[0]!.x + 20 })).toBe(false);
  });
});

describe('valet tips', () => {
  it('are full within par, drop a coin a second after, lose some for each dent, never below 0', () => {
    expect(valetTip('park', 1000, 0)).toBe(VALET_MAX_TIP);
    expect(valetTip('park', VALET_PAR_MS.park, 0)).toBe(VALET_MAX_TIP);
    expect(valetTip('park', VALET_PAR_MS.park + 5000, 0)).toBe(VALET_MAX_TIP - 5);
    expect(valetTip('fetch', 1000, 1)).toBe(VALET_MAX_TIP - VALET_DENT);
    expect(valetTip('fetch', 999_999, 3)).toBe(0);
  });
});
