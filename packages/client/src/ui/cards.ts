/** Turning protocol card strings ("Ah", "Td") into labels and HTML cards. */
import { h } from './dom';

const SUIT_SYMBOLS: Record<string, string> = { c: '♣', d: '♦', h: '♥', s: '♠' };

export interface CardParts {
  rank: string;
  suit: string;
  red: boolean;
}

/** "Td" → { rank: "10", suit: "♦", red: true }. */
export function cardParts(card: string): CardParts {
  const rank = card.slice(0, -1);
  const suitLetter = card.slice(-1);
  return {
    rank: rank === 'T' ? '10' : rank,
    suit: SUIT_SYMBOLS[suitLetter] ?? '?',
    red: suitLetter === 'h' || suitLetter === 'd',
  };
}

/** An HTML playing card; null draws a face-down card. */
export function cardEl(card: string | null, size: 'small' | 'big' = 'small'): HTMLElement {
  if (!card) return h('div', { className: `card back ${size}` });
  const { rank, suit, red } = cardParts(card);
  return h(
    'div',
    { className: `card ${size}${red ? ' red' : ''}`, title: `${rank}${suit}` },
    h('span', { className: 'rank' }, rank),
    h('span', { className: 'suit' }, suit),
  );
}
