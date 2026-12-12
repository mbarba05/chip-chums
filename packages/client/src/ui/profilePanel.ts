/** Your stats and the leaderboard (the 🏆 button in the HUD). */
import type { GameKind, LeaderboardEntry, PlayerStats } from '@chip-chums/shared';
import { h } from './dom';
import { fmt } from './tableKit';

const GAME_NAMES: Record<GameKind, string> = {
  holdem: "Hold'em hands",
  blackjack: 'Blackjack rounds',
  roulette: 'Roulette spins',
  slots: 'Slot spins',
};

export class ProfilePanel {
  readonly el: HTMLElement;
  private readonly body = h('div', { className: 'profile-body' }, 'Loading…');

  constructor(parent: HTMLElement) {
    this.el = h(
      'div',
      { className: 'panel profile', hidden: true },
      h(
        'div',
        { className: 'cashier-head' },
        h('h2', {}, '🏆 Stats & leaderboard'),
        h('button', { className: 'btn small', onclick: () => this.close() }, '✕'),
      ),
      this.body,
    );
    parent.append(this.el);
  }

  get open(): boolean {
    return !this.el.hidden;
  }

  toggle(): boolean {
    this.el.hidden = !this.el.hidden;
    if (this.open) this.body.textContent = 'Loading…';
    return this.open;
  }

  close(): void {
    this.el.hidden = true;
  }

  render(name: string, stats: PlayerStats, leaderboard: LeaderboardEntry[]): void {
    const row = (label: string, value: string) =>
      h('tr', {}, h('td', {}, label), h('td', {}, value));
    const signed = (n: number) => (n > 0 ? `+${fmt(n)}` : fmt(n));
    this.body.replaceChildren(
      h('h3', {}, name),
      h(
        'table',
        { className: 'stats' },
        row('Rounds played', fmt(stats.roundsPlayed)),
        ...(Object.keys(GAME_NAMES) as GameKind[]).map((g) =>
          row(GAME_NAMES[g], fmt(stats.roundsByGame[g])),
        ),
        row('Biggest win', `🪙 ${fmt(stats.biggestWin)}`),
        row('Net winnings', `🪙 ${signed(stats.netWinnings)}`),
      ),
      h('h3', {}, 'Richest players (chips + cash)'),
      h(
        'ol',
        { className: 'leaderboard' },
        ...leaderboard.map((e) =>
          h(
            'li',
            { className: e.you ? 'you' : '' },
            h('span', {}, e.name),
            h('b', {}, fmt(e.worth)),
          ),
        ),
      ),
    );
  }
}
