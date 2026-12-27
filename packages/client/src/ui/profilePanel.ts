/**
 * Your stats and the leaderboard (the 🏆 button in the HUD), plus settings:
 * how strong the drunk screen effects are, and a transfer code to play this
 * account on another device.
 */
import {
  MEDALS,
  type GameKind,
  type LeaderboardEntry,
  type PlayerStats,
  type TrialBests,
} from '@chip-chums/shared';
import { EFFECT_SETTINGS, SETTING_LABELS, type EffectSetting } from '../drinks/drinkLogic';
import { h } from './dom';
import { fmt } from './tableKit';

const GAME_NAMES: Record<GameKind, string> = {
  holdem: "Hold'em hands",
  blackjack: 'Blackjack rounds',
  roulette: 'Roulette spins',
  slots: 'Slot spins',
  craps: 'Craps rolls',
  wheel: 'Wheel spins',
  plinko: 'Plinko drops',
  horses: 'Races bet on',
};

/** "🥇 2 · 🥉 1", best first. */
function medals(bests: TrialBests): string {
  const won = Object.values(bests).map((b) => b.medal);
  const counts = [3, 2, 1].map((m) => [MEDALS[m], won.filter((w) => w === m).length] as const);
  return (
    counts
      .filter(([, n]) => n > 0)
      .map(([medal, n]) => `${medal} ${n}`)
      .join(' · ') || 'None yet'
  );
}

export class ProfilePanel {
  readonly el: HTMLElement;
  private readonly body = h('div', { className: 'profile-body' }, 'Loading…');
  private readonly effectButtons = new Map<EffectSetting, HTMLButtonElement>();
  private readonly transfer = h('div', { className: 'profile-transfer' });
  private readonly transferButton = h(
    'button',
    { className: 'btn small', onclick: () => this.onTransfer() },
    'Get a transfer code',
  );
  private readonly transferOut = h('div', { className: 'transfer-code', hidden: true });

  constructor(
    parent: HTMLElement,
    private readonly onEffects: (setting: EffectSetting) => void,
    private readonly onTransfer: () => void,
  ) {
    const effects = h('div', { className: 'cashier-tabs' });
    for (const setting of EFFECT_SETTINGS) {
      const button = h(
        'button',
        { className: 'btn small', onclick: () => this.onEffects(setting) },
        SETTING_LABELS[setting],
      );
      this.effectButtons.set(setting, button);
      effects.append(button);
    }
    this.transfer.append(
      h('h3', {}, 'Play on another device'),
      h(
        'p',
        { className: 'muted small' },
        'Get a code here, then type it on the other device’s menu (Have a transfer code?). Your chips and cash come along.',
      ),
      this.transferButton,
      this.transferOut,
    );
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
      h(
        'div',
        { className: 'profile-settings' },
        h('h3', {}, 'Drunk screen effects'),
        effects,
        this.transfer,
      ),
    );
    parent.append(this.el);
  }

  setEffectSetting(setting: EffectSetting): void {
    for (const [s, button] of this.effectButtons) button.classList.toggle('picked', s === setting);
  }

  /** Transfer codes need the online server (offline saves stay on this device). */
  setOnline(online: boolean): void {
    this.transfer.hidden = !online;
    this.transferOut.hidden = true;
  }

  showTransferCode(code: string, expiresAt: number, serverNow: number): void {
    const minutes = Math.max(1, Math.round((expiresAt - serverNow) / 60_000));
    this.transferOut.hidden = false;
    this.transferOut.replaceChildren(
      h('code', {}, code),
      h(
        'span',
        { className: 'muted small' },
        `Works once, for ${minutes} minutes. Don’t share it: it signs in as you.`,
      ),
    );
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

  render(
    name: string,
    accountId: string | null,
    stats: PlayerStats,
    leaderboard: LeaderboardEntry[],
  ): void {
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
          row(GAME_NAMES[g], fmt(stats.roundsByGame[g] ?? 0)),
        ),
        row('Biggest win', `🪙 ${fmt(stats.biggestWin)}`),
        row('Net winnings', `🪙 ${signed(stats.netWinnings)}`),
        row('Chip Cups won', `🏁 ${fmt(stats.cupsWon ?? 0)}`),
        row('Plushes won', `🧸 ${fmt(stats.plushWon ?? 0)}`),
        row('Time trial medals', medals(stats.trials ?? {})),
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
      ...(accountId
        ? [h('p', { className: 'muted small account-id' }, `Account ID: ${accountId}`)]
        : []),
    );
  }
}
