/** In-lobby overlay: lobby name and player count, invite code, chips and cash, leave button. */
import type { LobbyInfo } from '@chip-chums/shared';
import { h } from './dom';
import { toast } from './prompt';

export class Hud {
  readonly el: HTMLElement;
  private readonly lobbyName = h('strong');
  private readonly players = h('span', { className: 'muted' });
  private readonly invite = h('div', { className: 'invite' });
  private readonly chips = h('div', {
    className: 'chips',
    title: 'Chips: what you bet at the tables',
  });
  private readonly cash = h('div', {
    className: 'cash',
    title: 'Cash: trade it for chips (and back) at the cashier',
  });

  constructor(
    private readonly parent: HTMLElement,
    onLeave: () => void,
    onProfile: () => void,
    onSettings: () => void,
  ) {
    this.el = h(
      'div',
      { className: 'hud', hidden: true },
      h('div', { className: 'panel lobby' }, this.lobbyName, this.players, this.invite),
      h('div', { className: 'wallet' }, this.cash, this.chips),
      h(
        'button',
        { className: 'btn small trophy', title: 'Stats & leaderboard', onclick: onProfile },
        '🏆',
      ),
      h(
        'button',
        { className: 'btn small trophy', title: 'Settings (sound)', onclick: onSettings },
        '⚙️',
      ),
      h('button', { className: 'btn small leave', onclick: onLeave }, 'Leave'),
    );
    parent.append(this.el);
  }

  show(visible: boolean): void {
    this.el.hidden = !visible;
  }

  setLobby(lobby: LobbyInfo): void {
    this.lobbyName.textContent = lobby.name;
    this.invite.replaceChildren();
    if (!lobby.inviteCode) return;
    const code = lobby.inviteCode;
    const link = `${location.origin}${location.pathname}?join=${code}`;
    this.invite.append(
      h('span', { className: 'muted' }, 'Invite code'),
      h('code', {}, code),
      h(
        'button',
        {
          className: 'btn small',
          onclick: () => {
            void navigator.clipboard?.writeText(link).then(
              () => toast(this.parent, 'Invite link copied, send it to your friends!'),
              () => toast(this.parent, link, 6000),
            );
          },
        },
        'Copy invite link',
      ),
    );
  }

  setPlayerCount(n: number, capacity: number, patrons = 0): void {
    const extra = patrons ? ` · ${patrons} patron${patrons === 1 ? '' : 's'}` : '';
    this.players.textContent = `${n} / ${capacity} players${extra}`;
  }

  setWallet(chips: number, cash: number): void {
    this.chips.textContent = `🪙 ${chips.toLocaleString('en-US')}`;
    this.cash.textContent = `💵 ${cash.toLocaleString('en-US')}`;
  }
}
