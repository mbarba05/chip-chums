/**
 * The blackjack table screen: dealer's hand up top, everyone at the table on
 * the right, and your hands, bet and actions at the bottom.
 *
 * Bets are built from chips and sent once; while betting is open you can
 * change it. Action buttons come from the view's `legal` field, so only legal
 * moves are ever offered (the server re-checks anyway).
 */
import { replayBlackjack, type BlackjackView } from '@chip-chums/shared';
import type { ServerClock } from '../net/clock';
import { bettingStatus, handOutcomeText, roundBanner } from './blackjackLogic';
import { cardEl } from './cards';
import { h } from './dom';
import { burstSize, coinBurst } from './effects';
import {
  ChipPicker,
  TimerBar,
  countdown,
  fmt,
  tickCountdowns,
  verifyButton,
  type FairnessProof,
  type TableScreen,
} from './tableKit';

export type BlackjackSend =
  { type: 'bet'; amount: number; pairs?: number } | { type: 'hit' | 'stand' | 'double' | 'split' };

/** The Perfect Pairs side bet, as a share of the main bet (it can be up to the main bet). */
const PAIRS_SHARES = [
  { share: 0, label: 'Off' },
  { share: 0.25, label: '¼' },
  { share: 0.5, label: '½' },
  { share: 1, label: 'Match' },
] as const;

const PAIR_NAMES = {
  mixed: 'Mixed pair',
  colored: 'Colored pair',
  perfect: 'Perfect pair',
} as const;

/** What a Perfect Pairs bet shows: the pair (and its winnings), or a miss once it's settled. */
function pairsText(
  pairs: NonNullable<BlackjackView['players'][number]['pairs']>,
  settled: boolean,
): string {
  if (pairs.result)
    return `${PAIR_NAMES[pairs.result]}!${pairs.payout ? ` +${fmt(pairs.payout - pairs.bet)}` : ''}`;
  return settled ? 'No pair' : `Pairs ${fmt(pairs.bet)}`;
}

export class BlackjackPanel implements TableScreen<BlackjackView> {
  readonly el: HTMLElement;
  private readonly title = h('div', { className: 'hd-street' });
  private readonly dealer = h('div', { className: 'bj-dealer' });
  private readonly banner = h('div', { className: 'hd-banner' });
  private readonly seats = h('div', { className: 'hd-seats' });
  private readonly hands = h('div', { className: 'bj-hands' });
  private readonly actions = h('div', { className: 'hd-actions' });
  private readonly picker = new ChipPicker((v) => this.addChip(v));
  private readonly timer: TimerBar;
  private readonly help = h('div', { className: 'hd-help' });
  private readonly verify = verifyButton(() => {
    const p = this.proof();
    if (p) this.onVerify(p);
  });
  private view: BlackjackView | null = null;
  private me = '';
  private wallet = 0;
  private pending = 0;
  private lastBet = 0;
  /** The Perfect Pairs side bet, as a share of the main bet (0: none). */
  private pairsShare = 0;
  private celebrated = '';

  constructor(
    parent: HTMLElement,
    private readonly send: (action: BlackjackSend) => void,
    private readonly clock: ServerClock,
    private readonly onVerify: (proof: FairnessProof) => void,
  ) {
    this.timer = new TimerBar(clock);
    this.el = h(
      'div',
      { className: 'table-screen', hidden: true },
      h('div', { className: 'hd-table' }, this.title, this.dealer, this.banner),
      this.seats,
      h(
        'div',
        { className: 'hd-me' },
        this.hands,
        this.actions,
        this.timer.el,
        h('div', { className: 'hd-foot' }, this.help, this.verify),
      ),
    );
    parent.append(this.el);
  }

  get visible(): boolean {
    return !this.el.hidden;
  }

  show(visible: boolean): void {
    this.el.hidden = !visible;
    if (!visible) {
      this.view = null;
      this.pending = 0;
    }
  }

  render(view: BlackjackView, me: string, wallet: number): void {
    const prev = this.view;
    this.view = view;
    this.me = me;
    this.wallet = wallet;
    const { min, max } = view.limits;
    this.title.textContent = `Blackjack · Bets ${fmt(min)}–${fmt(max)}`;
    this.help.textContent =
      'Blackjack pays 3:2 · dealer stands on soft 17 · Perfect Pairs 25:1 / 12:1 / 6:1 · Esc to stand up';

    // Dealer
    this.dealer.replaceChildren(
      ...(view.dealer.length
        ? view.dealer.map((c) => cardEl(c, 'small'))
        : [h('div', { className: 'card slot small' }), h('div', { className: 'card slot small' })]),
      view.dealerTotal !== null
        ? h('span', { className: 'bj-total' }, String(view.dealerTotal))
        : '',
    );

    this.renderSeats(view);
    this.renderMyHands(view);

    // Actions: rebuild only when the situation changes, so a click isn't lost mid-render.
    const key = `${view.phase}|${view.turn?.playerId}|${view.turn?.hand}|${JSON.stringify(view.legal)}|${view.bets[me]}`;
    const prevKey = prev
      ? `${prev.phase}|${prev.turn?.playerId}|${prev.turn?.hand}|${JSON.stringify(prev.legal)}|${prev.bets[me]}`
      : '';
    if (key !== prevKey) this.renderActions(view);
    this.picker.update(view.limits, wallet);
    this.timer.set(view.legal ? view.turnDeadline : null);

    // Banner
    if (view.phase === 'result') {
      const { text, win } = roundBanner(view, me);
      this.banner.textContent = text;
      this.banner.classList.toggle('win', win);
      const round = view.fairness.commitment ?? '';
      const mine = view.players.find((p) => p.id === me);
      if (win && mine && this.celebrated !== round) {
        this.celebrated = round;
        const stake = mine.hands.reduce((s, x) => s + x.bet, 0);
        const profit = mine.hands.reduce((s, x) => s + x.payout - x.bet, 0);
        coinBurst(this.banner, burstSize(profit, stake));
      }
    } else if (view.phase === 'betting') {
      this.banner.classList.remove('win');
      this.banner.replaceChildren(
        bettingStatus(view, me),
        view.bettingEndsAt !== null
          ? countdown(view.bettingEndsAt, (s) => ` · cards in ${s}s`)
          : '',
      );
    } else {
      this.banner.classList.remove('win');
      const turnName = view.turn ? this.nameOf(view.turn.playerId) : null;
      this.banner.textContent =
        view.turn?.playerId === me ? 'Your turn' : turnName ? `${turnName} is playing…` : '';
    }
    this.verify.hidden = !this.proof();
    this.tick();
  }

  tick(): void {
    if (!this.view) return;
    tickCountdowns(this.el, this.clock);
    this.timer.tick();
  }

  private nameOf(id: string): string {
    return this.view?.seats.find((s) => s?.id === id)?.name ?? 'Someone';
  }

  private proof(): FairnessProof | null {
    const v = this.view;
    if (!v || v.phase !== 'result' || !v.fairness.seed || !v.fairness.commitment) return null;
    if (v.dealer.some((c) => c === null)) return null;
    const cards = [
      ...v.players.flatMap((p) => p.hands.flatMap((x) => x.cards)),
      ...(v.dealer as string[]),
    ];
    const seed = v.fairness.seed;
    return {
      game: 'blackjack',
      commitment: v.fairness.commitment,
      seed,
      replay: () => replayBlackjack({ seed, cards }),
    };
  }

  private renderSeats(view: BlackjackView): void {
    this.seats.replaceChildren(
      ...view.seats.flatMap((seat) => {
        if (!seat) return [];
        const p = view.players.find((x) => x.id === seat.id);
        const turn = view.turn?.playerId === seat.id;
        const bet = view.bets[seat.id];
        return [
          h(
            'div',
            { className: `hd-seat${turn ? ' turn' : ''}${seat.id === this.me ? ' me' : ''}` },
            h('div', { className: 'hd-name' }, seat.name ?? '…'),
            h('div', { className: 'hd-stack' }, `🪙 ${fmt(seat.chips)}`),
            turn && view.turnDeadline !== null
              ? h(
                  'div',
                  { className: 'hd-status thinking' },
                  'Thinking ',
                  countdown(view.turnDeadline),
                )
              : !p && view.phase === 'betting'
                ? h(
                    'div',
                    { className: 'hd-status' },
                    bet !== undefined ? `Bet ${fmt(bet)}` : 'Betting…',
                  )
                : null,
            ...(p?.hands ?? []).map((hand) =>
              h(
                'div',
                { className: 'bj-seat-hand' },
                h('div', { className: 'hd-cards' }, ...hand.cards.map((c) => cardEl(c))),
                h(
                  'span',
                  { className: 'hd-status' },
                  `${hand.total} · ${handOutcomeText(hand) || `bet ${fmt(hand.bet)}`}`,
                ),
              ),
            ),
            p?.pairs?.result
              ? h(
                  'div',
                  { className: 'hd-status bj-pairs hit' },
                  `🃏 ${PAIR_NAMES[p.pairs.result]}!`,
                )
              : null,
          ),
        ];
      }),
    );
  }

  private renderMyHands(view: BlackjackView): void {
    const mine = view.players.find((p) => p.id === this.me);
    if (!mine) {
      this.hands.replaceChildren();
      return;
    }
    this.hands.replaceChildren(
      ...mine.hands.map((hand, i) =>
        h(
          'div',
          {
            className: `bj-hand${view.turn?.playerId === this.me && view.turn.hand === i ? ' active' : ''}${hand.outcome ? ` ${hand.outcome}` : ''}`,
          },
          h('div', { className: 'bj-cards' }, ...hand.cards.map((c) => cardEl(c, 'big'))),
          h(
            'div',
            { className: 'bj-hand-info' },
            h('span', { className: 'bj-total' }, String(hand.total)),
            ` bet ${fmt(hand.bet)} `,
            hand.outcome ? h('b', {}, handOutcomeText(hand)) : null,
            i === 0 && mine.pairs
              ? h(
                  'span',
                  { className: `bj-pairs${mine.pairs.result ? ' hit' : ''}` },
                  ` · 🃏 ${pairsText(mine.pairs, view.phase === 'result')}`,
                )
              : null,
          ),
        ),
      ),
    );
  }

  private addChip(value: number): void {
    const view = this.view;
    if (!view) return;
    this.pending = Math.min(this.pending + value, view.limits.max, this.wallet);
    this.renderActions(view);
  }

  private renderActions(view: BlackjackView): void {
    const btn = (label: string, cls: string, onclick: () => void, disabled = false) =>
      h('button', { className: `btn act ${cls}`, onclick, disabled }, label);

    if (view.phase === 'betting') {
      const placed = view.bets[this.me];
      const amount = this.pending;
      const sideFor = (n: number) => Math.floor(n * this.pairsShare);
      const canBet = amount >= view.limits.min && amount + sideFor(amount) <= this.wallet;
      const bet = (n: number) => {
        this.lastBet = n;
        this.pending = 0;
        const pairs = sideFor(n);
        this.send({ type: 'bet', amount: n, ...(pairs > 0 ? { pairs } : {}) });
      };
      const placedPairs = view.pairBets?.[this.me];
      // The Perfect Pairs side bet: off, or a share of the main bet.
      const pairsRow = h(
        'div',
        { className: 'bj-pairs-row' },
        h('span', { className: 'bj-pairs-label' }, '🃏 Perfect Pairs'),
        ...PAIRS_SHARES.map(({ share, label }) =>
          h(
            'button',
            {
              className: `btn pill${this.pairsShare === share ? ' on' : ''}`,
              onclick: () => {
                this.pairsShare = share;
                this.renderActions(view);
              },
            },
            label,
          ),
        ),
        h(
          'span',
          { className: 'bj-pairs-amt' },
          amount && sideFor(amount)
            ? `+${fmt(sideFor(amount))}`
            : placedPairs && !amount
              ? `on: ${fmt(placedPairs)}`
              : '',
        ),
      );
      const row = h(
        'div',
        { className: 'bj-bet-row' },
        h(
          'div',
          { className: 'bj-pending' },
          placed !== undefined && !amount ? `Your bet: ${fmt(placed)}` : `Bet: ${fmt(amount)}`,
        ),
        btn(
          'Clear',
          'fold',
          () => {
            this.pending = 0;
            this.renderActions(view);
          },
          !amount,
        ),
        btn(placed !== undefined ? 'Change bet' : 'Deal me in', 'call', () => bet(amount), !canBet),
        this.lastBet && placed === undefined && !amount
          ? btn(
              `Rebet ${fmt(this.lastBet)}`,
              'raise',
              () => bet(this.lastBet),
              this.lastBet + sideFor(this.lastBet) > this.wallet,
            )
          : null,
      );
      this.actions.replaceChildren(
        h('div', { className: 'bj-betting' }, this.picker.el, row, pairsRow),
      );
      return;
    }

    const legal = view.legal;
    if (!legal) {
      this.actions.replaceChildren();
      return;
    }
    this.actions.replaceChildren(
      btn('Hit', 'call', () => this.send({ type: 'hit' }), !legal.canHit),
      btn('Stand', 'fold', () => this.send({ type: 'stand' }), !legal.canStand),
      ...(legal.canDouble ? [btn('Double', 'raise', () => this.send({ type: 'double' }))] : []),
      ...(legal.canSplit ? [btn('Split', 'raise', () => this.send({ type: 'split' }))] : []),
    );
  }
}
