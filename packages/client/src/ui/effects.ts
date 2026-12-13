/** Little celebrations: a burst of coins for a win, a bigger one for a big win. */
import { sound } from '../audio/sound';
import { h } from './dom';

const COINS = ['🪙', '🪙', '🪙', '✨', '💰'];

/**
 * Throw coins out of the middle of `anchor`. `size` 1 is a normal win, up to
 * 3 for a jackpot. Pure CSS animation; the pieces remove themselves.
 */
export function coinBurst(anchor: HTMLElement, size = 1): void {
  sound.play(size >= 2 ? 'bigWin' : 'win');
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const box = anchor.getBoundingClientRect();
  const layer = h('div', { className: 'burst' });
  layer.style.left = `${box.left + box.width / 2}px`;
  layer.style.top = `${box.top + box.height / 2}px`;
  const count = 14 * size;
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + Math.random() * 0.4;
    const dist = (90 + Math.random() * 90) * (0.8 + size * 0.35);
    const piece = h('span', {}, COINS[i % COINS.length]!);
    piece.style.setProperty('--dx', `${Math.cos(angle) * dist}px`);
    piece.style.setProperty('--dy', `${Math.sin(angle) * dist - 60}px`);
    piece.style.setProperty('--spin', `${(Math.random() - 0.5) * 720}deg`);
    piece.style.animationDelay = `${Math.random() * 120}ms`;
    layer.append(piece);
  }
  document.body.append(layer);
  setTimeout(() => layer.remove(), 1600);
}

/** How big a celebration a win deserves, from its profit relative to the stake. */
export function burstSize(profit: number, stake: number): number {
  if (profit <= 0 || stake <= 0) return 0;
  const multiple = profit / stake;
  return multiple >= 20 ? 3 : multiple >= 3 ? 2 : 1;
}
