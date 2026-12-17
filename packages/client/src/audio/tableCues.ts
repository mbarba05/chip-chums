/**
 * The little sounds of a table, worked out from one view to the next: other
 * players' chips going down, a knock on the felt for a check, a fold, the
 * pot pushed to the winner, a fresh shuffle, the croupier's bell, and a
 * chime when it's your turn. (Your own chips, the cards being dealt, the
 * wheel, the dice and the reels have their own sounds already.)
 */
import type { TableView } from '@chip-chums/shared';

export type TableCue = 'chips' | 'knock' | 'fold' | 'push' | 'shuffle' | 'bell' | 'yourTurn';

const sumBets = (bets: Record<string, readonly { amount: number }[]>, skip: string) =>
  Object.entries(bets).reduce(
    (n, [id, list]) => (id === skip ? n : n + list.reduce((m, b) => m + b.amount, 0)),
    0,
  );

/** What to play for the change from `prev` to `next` (`me`: your player id). */
export function tableCues(prev: TableView | null, next: TableView, me: string): TableCue[] {
  if (!prev || prev.game !== next.game) return [];
  const cues: TableCue[] = [];
  switch (next.game) {
    case 'holdem': {
      const a = (prev as typeof next).state;
      const b = next.state;
      if (b.phase === 'waiting') break;
      if (a.phase === 'waiting' || a.handNumber !== b.handNumber) {
        cues.push('shuffle');
        if (b.toAct === me) cues.push('yourTurn');
        break;
      }
      for (const p of b.players) {
        if (p.id === me) continue;
        const was = a.players.find((x) => x.id === p.id);
        if (!was) continue;
        if (p.folded && !was.folded) cues.push('fold');
        else if (p.committed > was.committed) cues.push('chips');
        // Their turn passed with nothing put in: a check.
        else if (a.toAct === p.id && b.toAct !== p.id && !p.folded && b.street === a.street)
          cues.push('knock');
      }
      if (b.result && !a.result) cues.push('push');
      if (b.toAct === me && a.toAct !== me) cues.push('yourTurn');
      break;
    }
    case 'blackjack': {
      const a = (prev as typeof next).state;
      const b = next.state;
      const others = (bets: Record<string, number>) =>
        Object.entries(bets).reduce((n, [id, v]) => (id === me ? n : n + v), 0);
      if (others(b.bets) > others(a.bets)) cues.push('chips');
      if (a.phase === 'betting' && b.phase === 'playing') cues.push('shuffle');
      if (b.phase === 'result' && a.phase !== 'result') cues.push('push');
      if (b.turn?.playerId === me && a.turn?.playerId !== me) cues.push('yourTurn');
      break;
    }
    case 'roulette': {
      const a = (prev as typeof next).state;
      const b = next.state;
      if (sumBets(b.bets, me) > sumBets(a.bets, me)) cues.push('chips');
      // A new round of betting opens: the croupier rings the bell.
      if (a.phase === 'result' && b.phase === 'betting') cues.push('bell');
      break;
    }
    case 'craps': {
      const a = (prev as typeof next).state;
      const b = next.state;
      if (sumBets(b.bets, me) > sumBets(a.bets, me)) cues.push('chips');
      if (b.shooterId === me && a.shooterId !== me) cues.push('yourTurn');
      break;
    }
    case 'horses': {
      const a = (prev as typeof next).state;
      const b = next.state;
      const mine = (v: typeof b) => (v.bets[me] ?? []).reduce((s, x) => s + x.amount, 0);
      if (mine(b) > mine(a)) cues.push('chips');
      break;
    }
    case 'slots':
    case 'wheel':
    case 'plinko':
      break;
  }
  return cues;
}
