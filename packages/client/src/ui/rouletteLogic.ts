/**
 * The roulette betting board and the bookkeeping behind it: where each bet
 * sits on the layout, merging chips placed on the same spot, and what won.
 */
import { roulette, type Limits, type RouletteView } from '@chip-chums/shared';

type RouletteBet = roulette.RouletteBet;
const { betWins, pocketColor } = roulette;
import { fmt } from './tableKit';

/** How long the wheel spins before the result is shown (the 3D wheel uses it too). */
export const ROULETTE_SPIN_MS = 4500;

/** A place on the board to put chips: a bet without its amount. */
export type BetSpot =
  | { type: 'straight'; number: number }
  | { type: 'red' | 'black' | 'odd' | 'even' | 'low' | 'high' }
  | { type: 'dozen' | 'column'; index: 1 | 2 | 3 };

export function spotKey(spot: BetSpot | RouletteBet): string {
  if (spot.type === 'straight') return `n${spot.number}`;
  if (spot.type === 'dozen' || spot.type === 'column') return `${spot.type}${spot.index}`;
  return spot.type;
}

export interface BoardCell {
  spot: BetSpot;
  label: string;
  color: 'red' | 'black' | 'green' | 'outside';
  /** CSS grid placement: "row / col / row-end / col-end". */
  area: string;
}

/**
 * The standard layout: 0 on the left, numbers in three rows of twelve (3, 6 …
 * 36 on top), "2 to 1" column bets on the right, dozens and even-money bets
 * underneath.
 */
export const BOARD: readonly BoardCell[] = (() => {
  const cells: BoardCell[] = [
    { spot: { type: 'straight', number: 0 }, label: '0', color: 'green', area: '1 / 1 / 4 / 2' },
  ];
  for (let col = 0; col < 12; col++) {
    for (let row = 0; row < 3; row++) {
      const n = col * 3 + (3 - row);
      cells.push({
        spot: { type: 'straight', number: n },
        label: String(n),
        color: pocketColor(n) as 'red' | 'black',
        area: `${row + 1} / ${col + 2} / ${row + 2} / ${col + 3}`,
      });
    }
  }
  ([3, 2, 1] as const).forEach((index, row) =>
    cells.push({
      spot: { type: 'column', index },
      label: '2:1',
      color: 'outside',
      area: `${row + 1} / 14 / ${row + 2} / 15`,
    }),
  );
  ([1, 2, 3] as const).forEach((index, i) =>
    cells.push({
      spot: { type: 'dozen', index },
      label: ['1st 12', '2nd 12', '3rd 12'][i]!,
      color: 'outside',
      area: `4 / ${2 + i * 4} / 5 / ${6 + i * 4}`,
    }),
  );
  const even: Array<[BetSpot['type'], string]> = [
    ['low', '1–18'],
    ['even', 'Even'],
    ['red', '◆'],
    ['black', '◆'],
    ['odd', 'Odd'],
    ['high', '19–36'],
  ];
  even.forEach(([type, label], i) =>
    cells.push({
      spot: { type } as BetSpot,
      label,
      color: type === 'red' ? 'red' : type === 'black' ? 'black' : 'outside',
      area: `5 / ${2 + i * 2} / 6 / ${4 + i * 2}`,
    }),
  );
  return cells;
})();

/** Plain-language name of a bet spot, for tooltips. */
export function spotName(spot: BetSpot): string {
  switch (spot.type) {
    case 'straight':
      return `Number ${spot.number} (pays 35 to 1)`;
    case 'dozen':
      return `${['1st', '2nd', '3rd'][spot.index - 1]} dozen (pays 2 to 1)`;
    case 'column':
      return `Column ${spot.index} (pays 2 to 1)`;
    default:
      return `${spot.type[0]!.toUpperCase()}${spot.type.slice(1)} (pays 1 to 1)`;
  }
}

/**
 * Add a chip to the pending bets. Chips on the same spot merge, a spot never
 * holds more than the table max, and a player can't exceed `maxBets` spots per
 * spin (counting bets already placed this round). Returns an error message
 * instead when the chip can't go there.
 */
export function addChip(
  pending: readonly RouletteBet[],
  placed: readonly RouletteBet[],
  spot: BetSpot,
  amount: number,
  limits: Limits,
  maxBets: number,
): RouletteBet[] | string {
  const key = spotKey(spot);
  const existing = pending.find((b) => spotKey(b) === key);
  if (existing) {
    if (existing.amount >= limits.max) return `That spot is at the table max of ${fmt(limits.max)}`;
    return pending.map((b) =>
      b === existing ? { ...b, amount: Math.min(limits.max, b.amount + amount) } : b,
    );
  }
  if (pending.length + placed.length >= maxBets) return `At most ${maxBets} bets per spin`;
  return [
    ...pending,
    { ...spot, amount: Math.min(limits.max, Math.max(limits.min, amount)) } as RouletteBet,
  ];
}

export const totalOf = (bets: readonly RouletteBet[]) => bets.reduce((s, b) => s + b.amount, 0);

/** Keys of every board spot that wins on `n`, for highlighting. */
export function winningSpots(n: number): Set<string> {
  return new Set(
    BOARD.filter((c) => betWins({ ...c.spot, amount: 1 } as RouletteBet, n)).map((c) =>
      spotKey(c.spot),
    ),
  );
}

/** "17 Black · You win 70!" for the viewer, once the ball has landed. */
export function resultBanner(
  view: RouletteView,
  me: string,
): { text: string; win: boolean; profit: number; staked: number } {
  const r = view.lastResult;
  if (!r) return { text: '', win: false, profit: 0, staked: 0 };
  const color = r.color === 'green' ? 'Green' : r.color === 'red' ? 'Red' : 'Black';
  const staked = totalOf(view.bets[me] ?? []);
  const returned = r.returned[me] ?? 0;
  const profit = returned - staked;
  const outcome = !staked
    ? ''
    : profit > 0
      ? ` · You win ${fmt(profit)}!`
      : profit === 0
        ? ' · You get your chips back'
        : ` · You lose ${fmt(staked - returned)}`;
  return { text: `${r.number} ${color}${outcome}`, win: profit > 0, profit, staked };
}
