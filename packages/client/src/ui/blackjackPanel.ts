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
  | { type: 'bet'; amount: number; pairs?: number; threes?: number }
  | { type: 'hit' | 'stand' | 'double' | 'split' | 'insure' | 'noInsurance' };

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

const THREES_NAMES = {
  flush: 'Flush',
  straight: 'Straight',
  trips: 'Three of a kind',
  straightFlush: 'Straight flush',
  suitedTrips: 'Suited trips',
} as const;

/** What a 21+3 bet shows: the hand (and its winnings), or a miss once it's settled. */
function threesText(
  threes: NonNullable<BlackjackView['players'][number]['threes']>,
  settled: boolean,
): string {
  if (threes.result)
    return `${THREES_NAMES[threes.result]}!${threes.payout ? ` +${fmt(threes.payout - threes.bet)}` : ''}`;
  return settled ? 'No 21+3' : `21+3 ${fmt(threes.bet)}`;
}

/** What insurance shows: what it cost, and whether it paid. */
function insuranceText(
  insurance: NonNullable<BlackjackView['players'][number]['insurance']>,
  settled: boolean,
): string {
  if (!settled) return `Insured ${fmt(insurance.bet)}`;
  return insurance.payout
    ? `Insurance pays +${fmt(insurance.payout - insurance.bet)}`
    : 'Insurance lost';
}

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
  /** The 21+3 side bet, as a share of the main bet (0: none). */
  private threesShare = 0;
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
      'Blackjack pays 3:2 · dealer stands on soft 17 · insurance pays 2:1 · Perfect Pairs up to 25:1 · 21+3 up to 100:1 · drag to look round · Esc to stand up';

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
    // The insurance offer counts: it can arrive with nothing else changing, and its buttons
    // have to appear (and go once you've answered).
    const actionKey = (v: BlackjackView) =>
      `${v.phase}|${v.turn?.playerId}|${v.turn?.hand}|${JSON.stringify(v.legal)}|${v.bets[me]}|${v.insurance?.cost ?? '-'}`;
    const key = actionKey(view);
    const prevKey = prev ? actionKey(prev) : '';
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
      const deciding = view.insurance?.pending.length ?? 0;
      this.banner.textContent = view.insurance
        ? view.insurance.cost !== null
          ? 'Insurance?'
          : `Waiting for ${deciding} to decide on insurance…`
        : view.turn?.playerId === me
          ? 'Your turn'
          : turnName
            ? `${turnName} is playing…`
            : '';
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
            i === 0 && mine.threes
              ? h(
                  'span',
                  { className: `bj-pairs${mine.threes.result ? ' hit' : ''}` },
                  ` · 🎲 ${threesText(mine.threes, view.phase === 'result')}`,
                )
              : null,
            i === 0 && mine.insurance
              ? h(
                  'span',
                  { className: `bj-pairs${mine.insurance.payout ? ' hit' : ''}` },
                  ` · 🛡 ${insuranceText(mine.insurance, view.phase === 'result')}`,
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
      const pairsFor = (n: number) => Math.floor(n * this.pairsShare);
      const threesFor = (n: number) => Math.floor(n * this.threesShare);
      const sideFor = (n: number) => pairsFor(n) + threesFor(n);
      const canBet = amount >= view.limits.min && amount + sideFor(amount) <= this.wallet;
      const bet = (n: number) => {
        this.lastBet = n;
        this.pending = 0;
        const pairs = pairsFor(n);
        const threes = threesFor(n);
        this.send({
          type: 'bet',
          amount: n,
          ...(pairs > 0 ? { pairs } : {}),
          ...(threes > 0 ? { threes } : {}),
        });
      };
      // A side bet: off, or a share of the main bet.
      const sideRow = (
        label: string,
        share: () => number,
        setShare: (s: number) => void,
        side: (n: number) => number,
        placedSide: number | undefined,
      ) =>
        h(
          'div',
          { className: 'bj-pairs-row' },
          h('span', { className: 'bj-pairs-label' }, label),
          ...PAIRS_SHARES.map(({ share: s, label: l }) =>
            h(
              'button',
              {
                className: `btn pill${share() === s ? ' on' : ''}`,
                onclick: () => {
                  setShare(s);
                  this.renderActions(view);
                },
              },
              l,
            ),
          ),
          h(
            'span',
            { className: 'bj-pairs-amt' },
            amount && side(amount)
              ? `+${fmt(side(amount))}`
              : placedSide && !amount
                ? `on: ${fmt(placedSide)}`
                : '',
          ),
        );
      const pairsRow = sideRow(
        '🃏 Perfect Pairs',
        () => this.pairsShare,
        (s) => (this.pairsShare = s),
        pairsFor,
        view.pairBets?.[this.me],
      );
      const threesRow = sideRow(
        '🎲 21+3',
        () => this.threesShare,
        (s) => (this.threesShare = s),
        threesFor,
        view.threesBets?.[this.me],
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
        h('div', { className: 'bj-betting' }, this.picker.el, row, pairsRow, threesRow),
      );
      return;
    }

    // The dealer shows an ace: insurance, for half your bet, before anyone plays.
    const cost = view.insurance?.cost;
    if (cost !== null && cost !== undefined) {
      this.actions.replaceChildren(
        h('div', { className: 'bj-insurance' }, '🛡 Dealer shows an ace. Insurance pays 2:1.'),
        btn(
          `Insure (${fmt(cost)})`,
          'raise',
          () => this.send({ type: 'insure' }),
          cost > this.wallet,
        ),
        btn('No insurance', 'fold', () => this.send({ type: 'noInsurance' })),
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
