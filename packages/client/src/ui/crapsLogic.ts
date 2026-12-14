/**
 * The craps screen's rules of presentation, kept pure for testing: which bet
 * spots there are and when each is open, what's on them, and what to say
 * about a roll.
 */
import { craps, type CrapsView } from '@chip-chums/shared';

/** How long the 3D dice tumble before the result is shown. */
export const DICE_ROLL_MS = 1400;

/** Die faces ⚀–⚅ for 1–6. */
export const DIE_FACES = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];

export type SpotKey = string;
export type Tab = 'line' | 'numbers' | 'props';

export const TABS: [Tab, string][] = [
  ['line', 'Line & Field'],
  ['numbers', 'Place · Buy · Lay'],
  ['props', 'Hardways & Props'],
];

export interface Spot {
  key: SpotKey;
  tab: Tab;
  label: string;
  /** What it pays, short enough for the spot itself. */
  short: string;
  /** What it pays, in a few words. */
  pays: string;
  /** The bet a chip of this size puts here (adjusted to an amount the bet can take). */
  bet(amount: number, mine: readonly craps.TableBet[]): craps.CrapsBet | null;
}

const simple = (type: 'pass' | 'dontPass' | 'come' | 'dontCome' | 'field') => (amount: number) => ({
  type,
  amount,
});
/** Round down to a multiple (at least one of it). */
const multiple = (amount: number, of: number) => Math.max(of, Math.floor(amount / of) * of);
/** Round up to a multiple. */
const upTo = (amount: number, of: number) => Math.ceil(amount / of) * of;
const prop =
  (p: craps.Prop, of = 1) =>
  (amount: number): craps.CrapsBet => ({ type: 'prop', prop: p, amount: multiple(amount, of) });

const ratio = ([a, b]: [number, number]) => `${a}:${b}`;
const PLACE_PAYS: Record<craps.Point, string> = {
  4: '9:5',
  5: '7:5',
  6: '7:6',
  8: '7:6',
  9: '7:5',
  10: '9:5',
};
const six = (n: number) => n === 6 || n === 8;

/** The betting layout, tab by tab, in rows of six. */
export const SPOTS: Spot[] = [
  {
    key: 'pass',
    tab: 'line',
    label: 'Pass Line',
    short: '1:1',
    pays: 'Win on 7 or 11 on the come-out, then on the point before a 7 · 1:1',
    bet: simple('pass'),
  },
  {
    key: 'dontPass',
    tab: 'line',
    label: 'Don’t Pass',
    short: '1:1',
    pays: 'Win on 2 or 3 on the come-out (12 pushes), then on a 7 before the point · 1:1',
    bet: simple('dontPass'),
  },
  {
    key: 'come',
    tab: 'line',
    label: 'Come',
    short: '1:1',
    pays: 'A pass line bet that starts on the next roll · 1:1 · add odds once it moves to a number',
    bet: simple('come'),
  },
  {
    key: 'dontCome',
    tab: 'line',
    label: 'Don’t Come',
    short: '1:1',
    pays: 'A don’t pass bet that starts on the next roll · 1:1 · lay odds once it moves to a number',
    bet: simple('dontCome'),
  },
  {
    key: 'field',
    tab: 'line',
    label: 'Field',
    short: '1:1 · 2 & 12 more',
    pays: 'One roll: 3, 4, 9, 10, 11 pay 1:1 · 2 pays 2:1 · 12 pays 3:1',
    bet: simple('field'),
  },
  {
    key: 'odds',
    tab: 'line',
    label: 'Line Odds',
    short: '3-4-5×',
    pays: 'Behind your pass or don’t pass bet at true odds, no house edge: up to 3× on 4/10, 4× on 5/9, 5× on 6/8 (laying: up to a 6× win)',
    bet: (amount, mine) => {
      const on = lineBetOf(mine);
      return on ? { type: 'odds', on, amount } : null;
    },
  },
  ...craps.POINTS.map((n): Spot => ({
    key: `place${n}`,
    tab: 'numbers',
    label: `Place ${n}`,
    short: PLACE_PAYS[n],
    pays: `${n} before a 7 · pays ${PLACE_PAYS[n]}${six(n) ? ' (bet in 6s)' : ''} · off on the come-out unless working`,
    bet: (amount) => ({
      type: 'place',
      number: n,
      amount: six(n) ? Math.max(6, Math.round(amount / 6) * 6) : amount,
    }),
  })),
  ...craps.POINTS.map((n): Spot => ({
    key: `buy${n}`,
    tab: 'numbers',
    label: `Buy ${n}`,
    short: `${ratio(craps.trueOdds(n))} −5%`,
    pays: `${n} before a 7 at true odds (${ratio(craps.trueOdds(n))}), less a 5% commission when it wins · off on the come-out unless working`,
    bet: (amount) => ({
      type: 'buy',
      number: n,
      amount: n === 5 || n === 9 ? upTo(amount, 2) : amount,
    }),
  })),
  ...craps.POINTS.map((n): Spot => {
    const [a, b] = craps.trueOdds(n);
    return {
      key: `lay${n}`,
      tab: 'numbers',
      label: `Lay ${n}`,
      short: `${b}:${a} −5%`,
      pays: `A 7 before ${n}, at true odds (${b}:${a}), less 5% of the win · always working`,
      bet: (amount) => ({ type: 'lay', number: n, amount: upTo(amount, a) }),
    };
  }),
  ...craps.HARDWAYS.map((n): Spot => ({
    key: `hard${n}`,
    tab: 'props',
    label: `Hard ${n}`,
    short: `${craps.hardMultiple(n)}:1`,
    pays: `${n / 2} and ${n / 2} before a 7 or an easy ${n} · pays ${craps.hardMultiple(n)}:1 · off on the come-out unless working`,
    bet: (amount) => ({ type: 'hard', number: n, amount }),
  })),
  ...([6, 8] as const).map((n): Spot => ({
    key: `big${n}`,
    tab: 'props',
    label: `Big ${n}`,
    short: '1:1',
    pays: `${n} before a 7 · pays even money · always working`,
    bet: (amount) => ({ type: 'big', number: n, amount }),
  })),
  {
    key: 'any7',
    tab: 'props',
    label: 'Any 7',
    short: '4:1',
    pays: 'One roll: any 7 · pays 4:1',
    bet: prop('any7'),
  },
  {
    key: 'anyCraps',
    tab: 'props',
    label: 'Any Craps',
    short: '7:1',
    pays: 'One roll: 2, 3 or 12 · pays 7:1',
    bet: prop('anyCraps'),
  },
  {
    key: 'two',
    tab: 'props',
    label: 'Aces (2)',
    short: '30:1',
    pays: 'One roll: a 2 · pays 30:1',
    bet: prop('two'),
  },
  {
    key: 'three',
    tab: 'props',
    label: 'Ace-Deuce (3)',
    short: '15:1',
    pays: 'One roll: a 3 · pays 15:1',
    bet: prop('three'),
  },
  {
    key: 'yo',
    tab: 'props',
    label: 'Yo (11)',
    short: '15:1',
    pays: 'One roll: an 11 · pays 15:1',
    bet: prop('yo'),
  },
  {
    key: 'twelve',
    tab: 'props',
    label: 'Boxcars (12)',
    short: '30:1',
    pays: 'One roll: a 12 · pays 30:1',
    bet: prop('twelve'),
  },
  {
    key: 'horn',
    tab: 'props',
    label: 'Horn',
    short: '2 · 3 · 11 · 12',
    pays: 'One roll, split four ways on 2, 3, 11 and 12 (bet in 4s); the number that hits pays its odds',
    bet: prop('horn', 4),
  },
  {
    key: 'ce',
    tab: 'props',
    label: 'C & E',
    short: 'craps · 11',
    pays: 'One roll, half on any craps (7:1) and half on 11 (15:1) · bet an even amount',
    bet: prop('ce', 2),
  },
];

/** Every hop bet: the 21 ways two dice can land. */
export const HOPS: [number, number][] = [];
for (let a = 1; a <= 6; a++) for (let b = a; b <= 6; b++) HOPS.push([a, b]);

export const hopLabel = ([a, b]: [number, number]) =>
  `${DIE_FACES[a - 1]}${DIE_FACES[b - 1]} ${a}-${b} · ${a === b ? '30:1' : '15:1'}`;

/** The line bet a player's odds would back, if they have one. */
export function lineBetOf(mine: readonly craps.TableBet[]): craps.LineBet | null {
  const line = mine.find((b) => b.type === 'pass' || b.type === 'dontPass');
  return line ? (line.type as craps.LineBet) : null;
}

/** The spot on the board a bet shows on (come bets on a point stay on Come, line odds on Odds). */
export function spotKeyOf(b: craps.TableBet): SpotKey {
  if (b.type === 'odds') return b.on === 'pass' || b.on === 'dontPass' ? 'odds' : `odds-${b.on}`;
  if (b.type === 'come' || b.type === 'dontCome') return b.type;
  return craps.spotOf(b);
}

const spot = (key: SpotKey) => SPOTS.find((s) => s.key === key);

/** The bet a click on a spot places, or null if that spot has no meaning yet (odds with no line). */
export function betFor(
  key: SpotKey,
  amount: number,
  mine: readonly craps.TableBet[],
): craps.CrapsBet | null {
  return spot(key)?.bet(amount, mine) ?? null;
}

/** Why a spot is closed right now (shown as a tooltip), or null if it's open. */
export function spotClosed(
  key: SpotKey,
  view: CrapsView,
  mine: readonly craps.TableBet[],
): string | null {
  if (view.phase !== 'betting') return 'Wait for the dice to settle';
  // A small amount every bet can take; this asks only "is it allowed now?"
  const bet = betFor(key, 4, mine);
  if (!bet)
    return view.point === null ? 'Odds go on once there’s a point' : 'Make a line bet first';
  const error = craps.placementError(bet, view.point, mine);
  return error && !/at most/.test(error) ? error : null;
}

/** Chips a player has on a spot (come bets on their points included). */
export function stakedOn(mine: readonly craps.TableBet[], key: SpotKey): number {
  return mine.filter((b) => spotKeyOf(b) === key).reduce((s, b) => s + b.amount, 0);
}

/**
 * Odds a player could add to a come or don't come bet on its number now:
 * up to `amount`, capped by 3-4-5x (0 if none fit).
 */
export function comeOddsRoom(bet: craps.TableBet, mine: readonly craps.TableBet[]): number {
  if ((bet.type !== 'come' && bet.type !== 'dontCome') || !bet.point) return 0;
  const already = craps.oddsBehind(bet, mine).reduce((s, b) => s + b.amount, 0);
  return Math.max(0, craps.maxOdds(bet.type, bet.point, bet.amount) - already);
}

export const totalOf = (bets: readonly craps.TableBet[]) => bets.reduce((s, b) => s + b.amount, 0);

/** Short description of a bet on the table, e.g. "Come on 9". */
export function describeBet(b: craps.TableBet): string {
  if (b.type === 'odds') {
    const what = { pass: 'pass', dontPass: 'don’t pass', come: 'come', dontCome: 'don’t come' }[
      b.on
    ];
    return `Odds (${what}${b.point && (b.on === 'come' || b.on === 'dontCome') ? ` on ${b.point}` : ''})`;
  }
  if (b.type === 'hop') return `Hop ${b.dice[0]}-${b.dice[1]}`;
  const name = spot(spotKeyOf(b))?.label ?? b.type;
  return b.point ? `${name} on ${b.point}` : name;
}

/**
 * The banner after a roll: the stickman's call, and how it went for you.
 * `back` is what your decided bets returned (stake plus winnings).
 */
export function resultBanner(
  view: CrapsView,
  me: string,
): { text: string; win: boolean; back: number } {
  const r = view.lastRoll;
  if (!r) return { text: '', win: false, back: 0 };
  const call = craps.callRoll(r.dice, r.point);
  const back = r.returned[me];
  if (back === undefined) return { text: call, win: false, back: 0 };
  const lost = r.lost[me] ?? 0;
  const parts = [call];
  if (back > 0) parts.push(`You get ${back.toLocaleString('en-US')} back`);
  if (lost > 0) parts.push(`You lost ${lost.toLocaleString('en-US')}`);
  return { text: parts.join(' · '), win: back > 0, back };
}

// ------------------------------------------------------------------ chips on the felt

/**
 * Each seat's chip color on the felt, so you can tell whose bet is whose. The printed
 * layout is only white and yellow on green, so none of these clash with it.
 */
export const SEAT_CHIP_COLORS = ['#e8414b', '#4b8bff', '#b44bff', '#ff9f1a', '#2ec4b6', '#ff6fb5'];
/** Chips of someone who's stood up from the table but still has bets riding. */
export const AWAY_CHIP_COLOR = '#9a94ad';

/** The felt (table-local meters): 5.9 m by 2.5 m, centered, printed from a 1024×480 canvas. */
const feltX = (px: number) => (px / 1024 - 0.5) * 5.9;
const feltZ = (py: number) => (py / 480 - 0.5) * 2.5;

/** The middle of a number's point box (along the back of the layout). */
export function pointBox(point: number): { x: number; z: number } {
  const i = [4, 5, 6, 8, 9, 10].indexOf(point);
  return { x: -1.75 + i * 0.7, z: -0.85 };
}

/**
 * Where a bet's chips sit on the felt, in the table's own space. `x` is where along the
 * line this player's chips go (near their chair), and `slot` (0, 1, 2…: this player's turn
 * among those betting on the same spot) puts stacks side by side in the small boxes.
 */
export function betSpot(bet: craps.TableBet, x: number, slot: number): { x: number; z: number } {
  // Side by side inside a point box, a stack's width apart.
  const inBox = (point: number, dz: number) => {
    const box = pointBox(point);
    return { x: box.x + ((slot % 3) - 1) * 0.19, z: box.z + dz };
  };
  switch (bet.type) {
    case 'pass':
      return { x, z: feltZ(430) };
    case 'dontPass':
      return { x, z: feltZ(365) };
    case 'field':
      return { x, z: feltZ(285) };
    case 'come':
      return bet.point ? inBox(bet.point, -0.13) : { x, z: feltZ(180) };
    case 'dontCome':
      return bet.point
        ? inBox(bet.point, -0.13)
        : { x: feltX(95) + ((slot % 3) - 1) * 0.12, z: feltZ(75) };
    case 'place':
    case 'buy':
    case 'lay':
    case 'big':
      return inBox(bet.number, 0.12);
    case 'odds':
      // Behind the bet it backs: past the pass line, or beside its come bet.
      if (bet.point && (bet.on === 'come' || bet.on === 'dontCome'))
        return { ...inBox(bet.point, -0.13), x: inBox(bet.point, 0).x + 0.08 };
      return bet.on === 'dontPass' ? { x: x + 0.22, z: feltZ(365) } : { x, z: feltZ(430) + 0.17 };
    default:
      // Hardways, props and hops: the come box's left end, clear of where the dice rest.
      return { x: -1.9 + (slot % 5) * 0.22, z: feltZ(165) };
  }
}

/** Which bets share a spot on the felt (players' stacks there go side by side). */
export function feltSpotKey(bet: craps.TableBet): string {
  switch (bet.type) {
    case 'place':
    case 'buy':
    case 'lay':
    case 'big':
      return `number:${bet.number}`;
    case 'come':
    case 'dontCome':
      return bet.point ? `come:${bet.point}` : bet.type;
    case 'odds':
      return bet.point ? `come:${bet.point}` : `odds:${bet.on}`;
    case 'pass':
    case 'dontPass':
    case 'field':
      return bet.type;
    default:
      return 'center';
  }
}

/** How many chips tall a bet's stack is: taller for bigger bets, never a tower. */
export function stackHeight(amount: number): number {
  return Math.max(1, Math.min(6, 1 + Math.floor(Math.log2(Math.max(1, amount / 5)))));
}
