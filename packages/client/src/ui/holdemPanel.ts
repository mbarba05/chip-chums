/**
 * The Hold'em table screen shown while seated at a poker table.
 *
 * It only renders what the server sends (a HoldemView filtered for this
 * player) and sends back actions the view says are legal; the server
 * re-validates everything anyway.
 */
import {
  replayHoldem,
  type HoldemHandView,
  type HoldemView,
  type holdem,
} from '@chip-chums/shared';
import type { ServerClock } from '../net/clock';
import { cardEl } from './cards';
import { h } from './dom';
import { burstSize, coinBurst } from './effects';
import { STREET_LABELS, describeResult, raisePresets } from './holdemLogic';
import { countdown, fmt, verifyButton, type FairnessProof, type TableScreen } from './tableKit';

export class HoldemPanel implements TableScreen<HoldemView> {
  readonly el: HTMLElement;
  private readonly street = h('div', { className: 'hd-street' });
  private readonly board = h('div', { className: 'hd-board' });
  private readonly banner = h('div', { className: 'hd-banner' });
  private readonly seats = h('div', { className: 'hd-seats' });
  private readonly hole = h('div', { className: 'hd-hole' });
  private readonly actions = h('div', { className: 'hd-actions' });
  private readonly timer = h('div', { className: 'hd-timer' }, h('i'));
  private readonly help = h('div', { className: 'hd-help' });
  private readonly verify = verifyButton(() => {
    const p = this.proof();
    if (p) this.onVerify(p);
  });
  private celebrated = -1;
  private view: HoldemView | null = null;
  private me = '';
  private raiseTo = 0;
  /** Server time a countdown was first seen, to size the timer bar. */
  private deadlineSeen = new Map<number, number>();

  constructor(
    parent: HTMLElement,
    private readonly send: (action: holdem.HoldemAction) => void,
    private readonly clock: ServerClock,
    private readonly onVerify: (proof: FairnessProof) => void,
  ) {
    this.el = h(
      'div',
      { className: 'table-screen', hidden: true },
      h('div', { className: 'hd-table' }, this.street, this.board, this.banner),
      this.seats,
      h(
        'div',
        { className: 'hd-me' },
        this.hole,
        this.actions,
        this.timer,
        h('div', { className: 'hd-foot' }, this.help, this.verify),
      ),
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
    this.help.textContent = `Blinds ${fmt(view.blinds.smallBlind)}/${fmt(view.blinds.bigBlind)} · max buy-in ${fmt(view.maxBuyIn)} · drag to look round · Esc to stand up`;

    if (view.phase === 'waiting') {
      this.street.textContent = "Texas Hold'em";
      this.board.replaceChildren(
        ...Array.from({ length: 5 }, () => h('div', { className: 'card slot small' })),
      );
      this.hole.replaceChildren();
      this.actions.replaceChildren();
      this.renderSeats(view, null);
      this.verify.hidden = true;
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
    const won = view.phase === 'result' ? (view.result?.payouts[me] ?? 0) : 0;
    this.banner.classList.toggle('win', won > 0);
    if (won > 0 && this.celebrated !== view.handNumber) {
      this.celebrated = view.handNumber;
      const put = mine?.committed ?? 0;
      coinBurst(this.banner, burstSize(won - put, Math.max(put, view.blinds.bigBlind)));
    }
    this.verify.hidden = !this.proof();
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

  private proof(): FairnessProof | null {
    const v = this.view;
    if (!v || v.phase !== 'result' || !v.fairness.seed || !v.fairness.commitment) return null;
    const seed = v.fairness.seed;
    const input = { seed, players: v.players, dealerId: v.dealerId, board: v.board };
    return {
      game: "Hold'em",
      commitment: v.fairness.commitment,
      seed,
      replay: () => replayHoldem(input),
    };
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
