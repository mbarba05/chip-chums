/**
 * The Hold'em table screen shown while seated at a poker table.
 *
 * It only renders what the server sends (a HoldemView filtered for this
 * player) and sends back actions the view says are legal; the server
 * re-validates everything anyway.
 */
import type { HoldemHandView, HoldemView, holdem } from '@chip-chums/shared';
import type { ServerClock } from '../net/clock';
import { cardEl } from './cards';
import { h } from './dom';
import { STREET_LABELS, describeResult, raisePresets } from './holdemLogic';

const fmt = (n: number) => n.toLocaleString('en-US');

/** A span that tick() keeps updated with the seconds left until `deadline`. */
function countdown(deadline: number): HTMLElement {
  const el = h('span');
  el.dataset.deadline = String(deadline);
  return el;
}

export class HoldemPanel {
  readonly el: HTMLElement;
  private readonly street = h('div', { className: 'hd-street' });
  private readonly board = h('div', { className: 'hd-board' });
  private readonly banner = h('div', { className: 'hd-banner' });
  private readonly seats = h('div', { className: 'hd-seats' });
  private readonly hole = h('div', { className: 'hd-hole' });
  private readonly actions = h('div', { className: 'hd-actions' });
  private readonly timer = h('div', { className: 'hd-timer' }, h('i'));
  private readonly help = h('div', { className: 'hd-help' });
  private view: HoldemView | null = null;
  private me = '';
  private raiseTo = 0;
  /** Server time a countdown was first seen, to size the timer bar. */
  private deadlineSeen = new Map<number, number>();

  constructor(
    parent: HTMLElement,
    private readonly send: (action: holdem.HoldemAction) => void,
    private readonly clock: ServerClock,
  ) {
    this.el = h(
      'div',
      { className: 'holdem', hidden: true },
      h('div', { className: 'hd-table' }, this.street, this.board, this.banner),
      this.seats,
      h('div', { className: 'hd-me' }, this.hole, this.actions, this.timer, this.help),
    );
    parent.append(this.el);
  }

  show(visible: boolean): void {
    this.el.hidden = !visible;
    if (!visible) this.view = null;
  }

  get visible(): boolean {
    return !this.el.hidden;
  }

  render(view: HoldemView, me: string): void {
    const turnChanged =
      view.phase === 'waiting' ||
      !this.view ||
      this.view.phase === 'waiting' ||
      this.view.toAct !== view.toAct;
    this.view = view;
    this.me = me;
    const nameOf = (id: string) => view.seats.find((s) => s?.id === id)?.name ?? 'Someone';
    this.help.textContent = `Blinds ${fmt(view.blinds.smallBlind)}/${fmt(view.blinds.bigBlind)} · max buy-in ${fmt(view.maxBuyIn)} · Esc to stand up`;

    if (view.phase === 'waiting') {
      this.street.textContent = "Texas Hold'em";
      this.board.replaceChildren(
        ...Array.from({ length: 5 }, () => h('div', { className: 'card slot small' })),
      );
      this.hole.replaceChildren();
      this.actions.replaceChildren();
      this.renderSeats(view, null);
      this.tick();
      return;
    }

    this.street.textContent = `${STREET_LABELS[view.street]} · Pot ${fmt(view.pot)}`;
    this.board.replaceChildren(
      ...Array.from({ length: 5 }, (_, i) =>
        view.board[i]
          ? cardEl(view.board[i]!, 'small')
          : h('div', { className: 'card slot small' }),
      ),
    );
    const mine = view.players.find((p) => p.id === me);
    this.hole.replaceChildren(...(mine ? mine.hole.map((c) => cardEl(c, 'big')) : []));
    this.hole.classList.toggle('folded', !!mine?.folded);
    this.renderSeats(view, view);
    if (turnChanged || !view.legal) this.renderActions(view);
    this.banner.textContent = view.phase === 'result' ? describeResult(view, nameOf) : '';
    this.banner.classList.toggle(
      'win',
      view.phase === 'result' && (view.result?.payouts[me] ?? 0) > 0,
    );
    this.tick();
  }

  /** Update countdowns; called every frame. */
  tick(): void {
    const view = this.view;
    if (!view) return;
    if (view.phase !== 'playing') {
      const s = this.clock.secondsUntil(view.nextHandAt);
      const waiting = view.phase === 'waiting';
      const lead = waiting ? '' : `${this.banner.textContent?.split(' · Next hand')[0] ?? ''} · `;
      if (waiting) {
        const players = view.seats.filter(Boolean).length;
        this.banner.textContent =
          s !== null
            ? `Next hand in ${s}…`
            : players < 2
              ? 'Waiting for another player to sit down…'
              : 'Waiting for players with enough chips…';
      } else if (s !== null) {
        this.banner.textContent = `${lead}Next hand in ${s}…`;
      }
      this.timer.hidden = true;
      return;
    }
    const deadline = view.turnDeadline;
    this.timer.hidden = deadline === null || view.toAct !== this.me;
    for (const el of this.seats.querySelectorAll<HTMLElement>('[data-deadline]')) {
      el.textContent = `${this.clock.secondsUntil(Number(el.dataset.deadline))}s`;
    }
    if (deadline !== null) {
      if (!this.deadlineSeen.has(deadline)) {
        this.deadlineSeen.clear();
        this.deadlineSeen.set(deadline, this.clock.now());
      }
      const total = deadline - this.deadlineSeen.get(deadline)!;
      const left = Math.max(0, deadline - this.clock.now());
      const bar = this.timer.firstElementChild as HTMLElement;
      bar.style.width = `${total > 0 ? (left / total) * 100 : 0}%`;
      bar.classList.toggle('hurry', left < 8000);
    }
  }

  private renderSeats(view: HoldemView, hand: HoldemHandView | null): void {
    this.seats.replaceChildren();
    view.seats.forEach((seat) => {
      if (!seat) return;
      const p = hand?.players.find((x) => x.id === seat.id);
      const turn = hand?.phase === 'playing' && hand.toAct === seat.id;
      const status = !hand
        ? 'Waiting'
        : !p
          ? 'Sitting out'
          : p.folded
            ? 'Folded'
            : p.allIn
              ? 'All-in'
              : turn
                ? null
                : p.bet > 0
                  ? `Bet ${fmt(p.bet)}`
                  : '';
      const showCards =
        p && hand && !p.folded && p.id !== this.me && p.hole.some((c) => c !== null);
      this.seats.append(
        h(
          'div',
          {
            className: `hd-seat${turn ? ' turn' : ''}${seat.id === this.me ? ' me' : ''}${p?.folded ? ' out' : ''}`,
          },
          h(
            'div',
            { className: 'hd-name' },
            hand?.dealerId === seat.id ? h('span', { className: 'dealer' }, 'D') : null,
            seat.name ?? '???',
          ),
          h('div', { className: 'hd-stack' }, `🪙 ${fmt(p ? p.stack : seat.chips)}`),
          turn && hand.turnDeadline
            ? h(
                'div',
                { className: 'hd-status thinking' },
                'Thinking ',
                countdown(hand.turnDeadline),
              )
            : h('div', { className: 'hd-status' }, status ?? ''),
          showCards ? h('div', { className: 'hd-cards' }, ...p.hole.map((c) => cardEl(c))) : null,
        ),
      );
    });
  }

  private renderActions(view: HoldemHandView): void {
    const legal = view.legal;
    this.actions.replaceChildren();
    if (!legal || view.phase !== 'playing') return;
    const button = (label: string, cls: string, action: holdem.HoldemAction) =>
      h('button', { className: `btn act ${cls}`, onclick: () => this.send(action) }, label);

    this.actions.append(button('Fold', 'fold', { type: 'fold' }));
    if (legal.canCheck) this.actions.append(button('Check', 'check', { type: 'check' }));
    if (legal.canCall)
      this.actions.append(button(`Call ${fmt(legal.callAmount)}`, 'call', { type: 'call' }));

    if (legal.canRaise) {
      this.raiseTo = Math.min(legal.maxRaiseTo, Math.max(legal.minRaiseTo, this.raiseTo));
      const amount = h('span', {}, fmt(this.raiseTo));
      const slider = h('input', {
        type: 'range',
        className: 'hd-slider',
        min: String(legal.minRaiseTo),
        max: String(legal.maxRaiseTo),
        step: String(Math.max(1, view.blinds.smallBlind)),
        value: String(this.raiseTo),
        oninput: () => {
          this.raiseTo = Number(slider.value);
          amount.textContent = fmt(this.raiseTo);
        },
      });
      const setTo = (to: number) => {
        this.raiseTo = to;
        slider.value = String(to);
        amount.textContent = fmt(to);
      };
      const raise = h(
        'button',
        {
          className: 'btn act raise',
          onclick: () =>
            this.send(
              this.raiseTo >= legal.maxRaiseTo
                ? { type: 'allIn' }
                : { type: 'raise', to: this.raiseTo },
            ),
        },
        view.currentBet > 0 ? 'Raise to ' : 'Bet ',
        amount,
      );
      const presets = h(
        'div',
        { className: 'hd-presets' },
        ...raisePresets(legal, view).map((p) =>
          h('button', { className: 'btn small', onclick: () => setTo(p.to) }, p.label),
        ),
      );
      this.actions.append(h('div', { className: 'hd-raise' }, presets, slider), raise);
    } else if (legal.canAllIn) {
      this.actions.append(button(`All-in ${fmt(legal.maxRaiseTo)}`, 'raise', { type: 'allIn' }));
    }
  }
}
