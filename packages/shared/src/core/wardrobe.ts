/**
 * The wardrobe: everything a critter can wear beyond fur and an outfit color.
 * The clothing store (Threads) sells tops in three fits, hats, glasses and
 * sunglasses, and the colors to go with them; the salon (Critter Cuts) does
 * fur dye, hairstyles, facial hair and hair color.
 *
 * Every field is optional on an avatar, so older saves and older clients
 * still work: a missing field is the plain default (a regular-fit tee, no
 * hat, no glasses, no hair). Pure data and pricing rules, shared by the
 * server (which charges) and the client (which shows prices and previews).
 */

export const TOPS = [
  'tee',
  'tank',
  'polo',
  'hoodie',
  'sweater',
  'vest',
  'jacket',
  'blazer',
  'suit',
] as const;
export type TopStyle = (typeof TOPS)[number];

export const FITS = ['slim', 'regular', 'baggy'] as const;
export type Fit = (typeof FITS)[number];

export const HATS = [
  'none',
  'cap',
  'beanie',
  'bucket',
  'headband',
  'beret',
  'party',
  'cowboy',
  'fedora',
  'topHat',
  'crown',
] as const;
export type HatStyle = (typeof HATS)[number];

export const EYEWEAR = [
  'none',
  'glasses',
  'round',
  'sunglasses',
  'aviators',
  'star',
  'monocle',
] as const;
export type EyewearStyle = (typeof EYEWEAR)[number];

export const HAIRSTYLES = [
  'none',
  'tuft',
  'spikes',
  'mohawk',
  'bun',
  'ponytail',
  'bob',
  'curls',
  'pompadour',
  'afro',
] as const;
export type HairStyle = (typeof HAIRSTYLES)[number];

export const FACIAL_HAIR = [
  'none',
  'soulPatch',
  'mustache',
  'sideburns',
  'goatee',
  'handlebar',
  'beard',
] as const;
export type FacialHair = (typeof FACIAL_HAIR)[number];

/** One thing on a shop's shelf. */
export interface WardrobeItem<T extends string = string> {
  id: T;
  name: string;
  price: number;
  /** A little picture for the shop's button. */
  icon: string;
}

const item = <T extends string>(id: T, name: string, price: number, icon: string) => ({
  id,
  name,
  price,
  icon,
});

export const TOP_ITEMS: WardrobeItem<TopStyle>[] = [
  item('tee', 'T-Shirt', 40, '👕'),
  item('tank', 'Tank Top', 40, '🎽'),
  item('polo', 'Polo', 60, '👔'),
  item('hoodie', 'Hoodie', 80, '🧥'),
  item('sweater', 'Sweater', 90, '🧶'),
  item('vest', 'Vest', 120, '🦺'),
  item('jacket', 'Jacket', 150, '🧥'),
  item('blazer', 'Blazer', 250, '🕴️'),
  item('suit', 'Suit & Tie', 400, '👔'),
];

export const FIT_ITEMS: WardrobeItem<Fit>[] = [
  item('slim', 'Slim Fit', 25, 'S'),
  item('regular', 'Regular Fit', 25, 'M'),
  item('baggy', 'Baggy Fit', 25, 'XL'),
];

export const HAT_ITEMS: WardrobeItem<HatStyle>[] = [
  item('none', 'No Hat', 0, '🚫'),
  item('cap', 'Ball Cap', 50, '🧢'),
  item('beanie', 'Beanie', 50, '🧶'),
  item('bucket', 'Bucket Hat', 70, '🪣'),
  item('headband', 'Headband', 30, '🎗️'),
  item('beret', 'Beret', 80, '🎨'),
  item('party', 'Party Hat', 40, '🥳'),
  item('cowboy', 'Cowboy Hat', 120, '🤠'),
  item('fedora', 'Fedora', 150, '🎩'),
  item('topHat', 'Top Hat', 250, '🎩'),
  item('crown', 'Crown', 1000, '👑'),
];

export const EYEWEAR_ITEMS: WardrobeItem<EyewearStyle>[] = [
  item('none', 'No Glasses', 0, '🚫'),
  item('glasses', 'Square Glasses', 60, '👓'),
  item('round', 'Round Glasses', 70, '🤓'),
  item('sunglasses', 'Sunglasses', 90, '🕶️'),
  item('aviators', 'Aviators', 140, '😎'),
  item('star', 'Star Shades', 120, '🤩'),
  item('monocle', 'Monocle', 200, '🧐'),
];

export const HAIR_ITEMS: WardrobeItem<HairStyle>[] = [
  item('none', 'Just Fur', 0, '🚫'),
  item('tuft', 'Tuft', 40, '🌱'),
  item('spikes', 'Spikes', 60, '⚡'),
  item('mohawk', 'Mohawk', 80, '🦔'),
  item('bun', 'Top Bun', 70, '🍡'),
  item('ponytail', 'Ponytail', 70, '🎀'),
  item('bob', 'Bob', 80, '💇'),
  item('curls', 'Curls', 90, '➰'),
  item('pompadour', 'Pompadour', 120, '🕺'),
  item('afro', 'Afro', 150, '☁️'),
];

export const FACIAL_ITEMS: WardrobeItem<FacialHair>[] = [
  item('none', 'Clean Shaven', 0, '🚫'),
  item('soulPatch', 'Soul Patch', 30, '▪️'),
  item('mustache', 'Mustache', 40, '👨'),
  item('sideburns', 'Sideburns', 40, '🧔'),
  item('goatee', 'Goatee', 50, '🐐'),
  item('handlebar', 'Handlebar', 80, '🥸'),
  item('beard', 'Full Beard', 120, '🧔'),
];

export interface ColorItem {
  color: string;
  name: string;
  price: number;
}

/** Colors for hats and glasses frames (and sunglass lenses). */
export const ACCESSORY_COLORS: ColorItem[] = [
  { color: '#2b2440', name: 'Midnight', price: 20 },
  { color: '#f5f5f5', name: 'White', price: 20 },
  { color: '#d9344a', name: 'Red', price: 20 },
  { color: '#4b8bff', name: 'Blue', price: 20 },
  { color: '#2fae64', name: 'Green', price: 20 },
  { color: '#ffc83d', name: 'Yellow', price: 20 },
  { color: '#7b4bd1', name: 'Purple', price: 20 },
  { color: '#ff8fb1', name: 'Pink', price: 20 },
  { color: '#8a5a3c', name: 'Leather', price: 30 },
  { color: '#ffb000', name: 'Gold', price: 60 },
];

/** Hair (and facial hair) colors at the salon. */
export const HAIR_COLORS: ColorItem[] = [
  { color: '#2b2440', name: 'Jet Black', price: 40 },
  { color: '#6b3f22', name: 'Chestnut', price: 40 },
  { color: '#ffd66b', name: 'Blonde', price: 40 },
  { color: '#e8742a', name: 'Ginger', price: 40 },
  { color: '#c9ccd8', name: 'Silver', price: 40 },
  { color: '#f5f0e6', name: 'Snow', price: 40 },
  { color: '#ff7aa8', name: 'Pink', price: 80 },
  { color: '#4b8bff', name: 'Blue', price: 80 },
  { color: '#3fc46e', name: 'Green', price: 80 },
  { color: '#9b5de5', name: 'Purple', price: 80 },
];

/** The parts of a look the wardrobe adds (all optional on an avatar). */
export interface Wardrobe {
  top?: TopStyle;
  fit?: Fit;
  hat?: HatStyle;
  hatColor?: string;
  eyewear?: EyewearStyle;
  eyewearColor?: string;
  hair?: HairStyle;
  hairColor?: string;
  facial?: FacialHair;
}

/** Fields a shop can change, and what an unset one means. */
export const WARDROBE_DEFAULTS = {
  top: 'tee',
  fit: 'regular',
  hat: 'none',
  eyewear: 'none',
  hair: 'none',
  facial: 'none',
} as const satisfies Partial<Record<keyof Wardrobe, string>>;

/** The shops that change your look (the mart only has a small rack of hats and shades). */
export type ShopKind = 'salon' | 'tailor' | 'mart';

/** Everything a look change can touch: the wardrobe plus fur and outfit color. */
export type LookField = keyof Wardrobe | 'fur' | 'outfit';

/** Which shop changes each part of a look, and what it can be changed to. */
export const LOOK_FIELDS: Record<
  Exclude<LookField, 'fur' | 'outfit'>,
  { shop: ShopKind; items: readonly { price: number }[]; key: 'id' | 'color' }
> = {
  top: { shop: 'tailor', items: TOP_ITEMS, key: 'id' },
  fit: { shop: 'tailor', items: FIT_ITEMS, key: 'id' },
  hat: { shop: 'tailor', items: HAT_ITEMS, key: 'id' },
  hatColor: { shop: 'tailor', items: ACCESSORY_COLORS, key: 'color' },
  eyewear: { shop: 'tailor', items: EYEWEAR_ITEMS, key: 'id' },
  eyewearColor: { shop: 'tailor', items: ACCESSORY_COLORS, key: 'color' },
  hair: { shop: 'salon', items: HAIR_ITEMS, key: 'id' },
  hairColor: { shop: 'salon', items: HAIR_COLORS, key: 'color' },
  facial: { shop: 'salon', items: FACIAL_ITEMS, key: 'id' },
};
