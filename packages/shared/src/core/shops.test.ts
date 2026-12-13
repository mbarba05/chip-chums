import { describe, expect, it } from 'vitest';
import {
  SALON_DYES,
  STARTER_FURS,
  STARTER_OUTFITS,
  TAILOR_OUTFITS,
  findSwatch,
  priceLook,
} from './shops';

describe('shops', () => {
  it('sells every starter color back, so nobody is stuck with a look', () => {
    for (const c of STARTER_FURS) expect(findSwatch('fur', c)).toBeDefined();
    for (const c of STARTER_OUTFITS) expect(findSwatch('outfit', c)).toBeDefined();
  });

  it('has unique colors with positive whole prices', () => {
    for (const list of [SALON_DYES, TAILOR_OUTFITS]) {
      expect(new Set(list.map((s) => s.color)).size).toBe(list.length);
      for (const s of list) expect(Number.isInteger(s.price) && s.price > 0).toBe(true);
    }
  });

  it('finds colors whatever the case, and not across shops', () => {
    expect(findSwatch('fur', '#FF9F3A')?.name).toBe('Ginger');
    expect(findSwatch('fur', '#1d1d2b')).toBeUndefined();
  });
});

describe('the corner mart’s rack', () => {
  it('sells a few hats and shades, and nothing else', () => {
    expect(priceLook({}, { hat: 'cap', eyewear: 'sunglasses' }, 'mart')).toEqual({
      price: 50 + 90,
      changed: ['hat', 'eyewear'],
    });
    expect(priceLook({}, { hat: 'crown' }, 'mart')).toEqual({ error: 'They don’t sell that here' });
    expect(priceLook({}, { top: 'suit' }, 'mart')).toEqual({ error: 'They don’t do that here' });
    expect(priceLook({}, { hair: 'mohawk' }, 'mart')).toEqual({ error: 'They don’t do that here' });
  });
});
