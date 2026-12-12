/**
 * Main pot / side pot calculation and payout.
 *
 * When players go all-in for different amounts, a player can only win from
 * each opponent as much as they themselves put in. We split the money into
 * "layers" at every all-in level:
 *
 *   A all-in 50, B all-in 100, C bets 100
 *   → main pot  150 (50 × 3)   eligible: A, B, C
 *   → side pot  100 (50 × 2)   eligible: B, C
 *
 * Folded players' chips stay in the pots, but folded players can't win them.
 */
export interface Contribution {
  playerId: string;
  /** Total chips this player put in during the hand. */
  amount: number;
  folded: boolean;
}

export interface Pot {
  amount: number;
  /** Players who can win this pot (still in the hand and covered this layer). */
  eligible: string[];
}

export function computePots(contributions: readonly Contribution[]): Pot[] {
  const levels = [
    ...new Set(contributions.filter((c) => !c.folded && c.amount > 0).map((c) => c.amount)),
  ].sort((a, b) => a - b);

  const pots: Pot[] = [];
  let prev = 0;
  for (const level of levels) {
    let amount = 0;
    for (const c of contributions) amount += Math.max(0, Math.min(c.amount, level) - prev);
    const eligible = contributions
      .filter((c) => !c.folded && c.amount >= level)
      .map((c) => c.playerId);
    pots.push({ amount, eligible });
    prev = level;
  }

  // A folded player can't normally have put in more than every remaining
  // player, but if they did, those chips still belong in the last pot.
  const leftover = contributions.reduce((sum, c) => sum + Math.max(0, c.amount - prev), 0);
  const last = pots[pots.length - 1];
  if (leftover > 0 && last) last.amount += leftover;

  return pots.filter((p) => p.amount > 0);
}

export interface PotAward {
  amount: number;
  winners: string[];
}

export interface Distribution {
  /** Chips won per player (only players who won something appear). */
  payouts: Record<string, number>;
  awards: PotAward[];
}

/**
 * Award each pot to the eligible player(s) with the highest score.
 *
 * Ties split the pot evenly. Leftover odd chips go one at a time to the tied
 * winners in `oddChipOrder` (seat order starting left of the dealer), which
 * is the standard casino rule.
 */
export function distributePots(
  pots: readonly Pot[],
  scores: Readonly<Record<string, number>>,
  oddChipOrder: readonly string[],
): Distribution {
  const payouts: Record<string, number> = {};
  const awards: PotAward[] = [];
  const seat = (id: string) => {
    const i = oddChipOrder.indexOf(id);
    return i === -1 ? Number.MAX_SAFE_INTEGER : i;
  };

  for (const pot of pots) {
    const best = Math.max(...pot.eligible.map((id) => scores[id] ?? -Infinity));
    const winners = pot.eligible
      .filter((id) => scores[id] === best)
      .sort((a, b) => seat(a) - seat(b));
    if (winners.length === 0) throw new Error('Pot has no eligible winner');
    const share = Math.floor(pot.amount / winners.length);
    let remainder = pot.amount - share * winners.length;
    for (const id of winners) {
      payouts[id] = (payouts[id] ?? 0) + share + (remainder > 0 ? 1 : 0);
      remainder--;
    }
    awards.push({ amount: pot.amount, winners });
  }
  return { payouts, awards };
}
