/**
 * The studio card that plays when the game opens: "MB Studios" fades in over
 * black, holds, and fades out to the casino. A click or key skips it.
 */
import { h } from './dom';

/** How long the whole intro takes, in ms (the CSS animations match these). */
export const INTRO_MS = { card: 3200, reveal: 900 };

export function playIntro(parent: HTMLElement): Promise<void> {
  const card = h(
    'div',
    { className: 'intro-card' },
    h('div', { className: 'intro-chip' }, h('span', {}, 'MB')),
    h('div', { className: 'intro-name' }, 'MB STUDIOS'),
    h('div', { className: 'intro-presents' }, 'presents'),
  );
  const el = h('div', { className: 'intro' }, card);
  parent.append(el);
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      removeEventListener('keydown', finish);
      el.classList.add('reveal');
      setTimeout(() => el.remove(), INTRO_MS.reveal);
      resolve();
    };
    // Hold on black until the game has drawn its first frames (the first
    // load can stall the page), then start the card.
    let timer = 0;
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (done) return;
        card.classList.add('play');
        timer = window.setTimeout(finish, INTRO_MS.card);
      }),
    );
    el.addEventListener('pointerdown', finish);
    addEventListener('keydown', finish);
  });
}
