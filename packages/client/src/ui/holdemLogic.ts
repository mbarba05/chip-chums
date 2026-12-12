/**
 * Pure helpers behind the Hold'em table screen, kept free of the DOM so they
 * can be unit tested.
 */
import type { HoldemHandView, holdem } from '@chip-chums/shared';

type LegalActions = holdem.LegalActions;

export interface RaisePreset {
  label: string;
  to: number;
}

/**
 * Quick raise sizes. A "pot" raise means calling first, then raising by the
 * size of the pot after the call; all sizes are clamped to what's legal.
 */
export function raisePresets(
  legal: LegalActions,
  view: Pick<HoldemHandView, 'pot' | 'currentBet'>,
): RaisePreset[] {
  const potAfterCall = view.pot + legal.callAmount;
  const clamp = (n: number) =>
    Math.min(legal.maxRaiseTo, Math.max(legal.minRaiseTo, Math.floor(n)));
  const presets: RaisePreset[] = [
    { label: 'Min', to: legal.minRaiseTo },
    { label: '½ Pot', to: clamp(view.currentBet + potAfterCall / 2) },
    { label: 'Pot', to: clamp(view.currentBet + potAfterCall) },
    { label: 'All-in', to: legal.maxRaiseTo },
  ];
  // Drop sizes that collapse into the same amount as an earlier one.
  return presets.filter((p, i) => presets.findIndex((q) => q.to === p.to) === i);
}

/** One line summing up who won, e.g. "Mango wins 120 with Two Pair". */
export function describeResult(view: HoldemHandView, nameOf: (id: string) => string): string {
  const result = view.result;
  if (!result) return '';
  const winners = Object.entries(result.payouts)
    .filter(([, chips]) => chips > 0)
    .sort((a, b) => b[1] - a[1]);
  if (winners.length === 0) return 'Hand over';
  return winners
    .map(([id, chips]) => {
      const hand = result.hands[id];
      const how = result.wonWithoutShowdown || !hand ? '' : ` with ${hand.name}`;
      return `${nameOf(id)} wins ${chips.toLocaleString('en-US')}${how}`;
    })
    .join(' · ');
}

export const STREET_LABELS: Record<HoldemHandView['street'], string> = {
  preflop: 'Pre-flop',
  flop: 'Flop',
  turn: 'Turn',
  river: 'River',
  showdown: 'Showdown',
};
