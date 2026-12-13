import { describe, expect, it } from 'vitest';
import { priceLook } from './shops';
import {
  ACCESSORY_COLORS,
  EYEWEAR,
  EYEWEAR_ITEMS,
  FACIAL_HAIR,
  FACIAL_ITEMS,
  FITS,
  FIT_ITEMS,
  HAIRSTYLES,
  HAIR_ITEMS,
  HATS,
  HAT_ITEMS,
  TOPS,
  TOP_ITEMS,
} from './wardrobe';

describe('the wardrobe catalog', () => {
  it('has a shop item for every style, in the same order', () => {
    expect(TOP_ITEMS.map((i) => i.id)).toEqual([...TOPS]);
    expect(FIT_ITEMS.map((i) => i.id)).toEqual([...FITS]);
    expect(HAT_ITEMS.map((i) => i.id)).toEqual([...HATS]);
    expect(EYEWEAR_ITEMS.map((i) => i.id)).toEqual([...EYEWEAR]);
    expect(HAIR_ITEMS.map((i) => i.id)).toEqual([...HAIRSTYLES]);
    expect(FACIAL_ITEMS.map((i) => i.id)).toEqual([...FACIAL_HAIR]);
  });

  it('prices a basket at one shop, skipping what you already wear', () => {
    const plain = { fur: '#ff9f3a', outfit: '#3cc6c0' };
    expect(
      priceLook(plain, { hat: 'cap', hatColor: ACCESSORY_COLORS[0]!.color }, 'tailor'),
    ).toEqual({
      price: 50 + 20,
      changed: ['hat', 'hatColor'],
    });
    expect(priceLook({ ...plain, hat: 'cap' }, { hat: 'cap', top: 'tee' }, 'tailor')).toEqual({
      error: 'That’s what you’ve got on already',
    });
    expect(priceLook(plain, { hair: 'afro' }, 'tailor')).toEqual({
      error: 'They don’t do that here',
    });
    expect(priceLook(plain, { hat: 'sombrero' }, 'tailor')).toEqual({
      error: 'They don’t sell that here',
    });
    expect(priceLook(plain, { hairColor: '#123456' }, 'salon')).toEqual({
      error: 'They don’t sell that here',
    });
    expect(priceLook(plain, { fur: '#6fd3ff', facial: 'beard' }, 'salon')).toEqual({
      price: 150 + 120,
      changed: ['fur', 'facial'],
    });
  });
});
