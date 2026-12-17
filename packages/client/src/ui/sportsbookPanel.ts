/**
 * The sportsbook counter: the NFL games on the board with each team's price and chance,
 * a bet slip (one pick is a straight bet, more make a parlay), and your bets. The server
 * checks everything again and locks in the prices.
 */
import {
  SPORTS_LIMITS,
  fairChances,
  formatPrice,
  type SportsBet,
  type SportsBoard,
  type SportsGame,
  type SportsSide,
} from '@chip-chums/shared';
import { h } from './dom';
import {
  ago,
  kickoff,
  liveSlip,
  resultLine,
  resultsHeadline,
  shortName,
  slipQuote,
  togglePick,
  type SlipPick,
} from './sportsbookLogic';

const STAKES = [10, 50, 100, 500, 1000];

export class SportsbookPanel {
  readonly el: HTMLElement;
  private readonly chipsLine = h('div', { className: 'bar-cash' });
  private readonly games = h('div', { className: 'sb-games' });
  private readonly slipEl = h('div', { className: 'sb-slip' });
  private readonly betsEl = h('div', { className: 'sb-bets' });
  private readonly note = h('p', { className: 'cashier-note' });
  private board: SportsBoard | null = null;
  private slip: SlipPick[] = [];
  private stake = 100;
  private wallet = 0;

  constructor(
    parent: HTMLElement,
    private readonly bet: (picks: SlipPick[], stake: number) => void,
  ) {
    this.el = h(
      'div',
      { className: 'panel cashier sportsbook', hidden: true },
      h(
        'div',
        { className: 'cashier-head' },
        h('h2', {}, '🏈 Sportsbook'),
        h('button', { className: 'btn small', onclick: () => this.close() }, '✕'),
      ),
      h(
        'div',
        { className: 'cashier-speech' },
        'Real NFL games, real odds! Pick a team to win, or pick a few for a parlay.',
      ),
      this.chipsLine,
      this.games,
      this.slipEl,
      h('h3', { className: 'mart-heading' }, '🎟️ Your bets'),
      this.betsEl,
      this.note,
    );
    parent.append(this.el);
  }

  get open(): boolean {
    return !this.el.hidden;
  }

  show(wallet: number): void {
    this.el.hidden = false;
    this.wallet = wallet;
    this.render();
  }

  close(): void {
    this.el.hidden = true;
  }

  setWallet(chips: number): void {
    this.wallet = chips;
    if (this.open) this.render();
  }

  update(board: SportsBoard): void {
    const placed = this.board && board.bets.length > this.board.bets.length;
    this.board = board;
    this.slip = placed ? [] : liveSlip(this.slip, board.games);
    if (this.open) this.render();
  }

  private render(): void {
    const b = this.board;
    this.chipsLine.replaceChildren(
      h('span', { className: 'chips' }, `🪙 ${this.wallet.toLocaleString('en-US')}`),
    );
    if (!b) {
      this.games.replaceChildren(h('p', { className: 'muted' }, 'Loading the board…'));
      this.slipEl.replaceChildren();
      this.betsEl.replaceChildren();
      this.note.textContent = '';
      return;
    }
    if (!b.open) {
      this.games.replaceChildren(
        h(
          'p',
          { className: 'sb-closed' },
          'The sportsbook is closed right now: no odds coming in.',
        ),
      );
    } else if (!b.games.length) {
      this.games.replaceChildren(
        h(
          'p',
          { className: 'sb-closed' },
          'No games on the board right now. Check back closer to game day!',
        ),
      );
    } else {
      this.games.replaceChildren(...b.games.map((g) => this.gameRow(g)));
    }
    this.renderSlip(b);
    this.betsEl.replaceChildren(
      ...(b.bets.length
        ? b.bets.map((bet) => this.betRow(bet))
        : [h('p', { className: 'muted' }, 'No bets yet.')]),
    );
    const book = b.games[0]?.book;
    this.note.textContent = [
      book ? `Odds from ${book}` : null,
      b.updatedAt ? `updated ${ago(b.updatedAt, Date.now())}` : null,
      'settled when the game ends',
      'play money only',
    ]
      .filter(Boolean)
      .join(' · ');
  }

  private gameRow(g: SportsGame): HTMLElement {
    const chance = fairChances(g);
    const side = (s: SportsSide) => {
      const picked = this.slip.some((p) => p.gameId === g.id && p.side === s);
      const team = s === 'home' ? g.home : g.away;
      const price = s === 'home' ? g.homePrice : g.awayPrice;
      const pct = Math.round((s === 'home' ? chance.home : chance.away) * 100);
      return h(
        'button',
        {
          className: `sb-side${picked ? ' picked' : ''}`,
          title: team,
          onclick: () => {
            this.slip = togglePick(this.slip, g.id, s);
            this.render();
          },
        },
        h('span', { className: 'sb-team' }, `${s === 'home' ? '@ ' : ''}${shortName(team)}`),
        h('span', { className: 'sb-price' }, formatPrice(price)),
        h('span', { className: 'sb-pct' }, `${pct}%`),
      );
    };
    return h(
      'div',
      { className: 'sb-game' },
      h('div', { className: 'sb-when' }, kickoff(g.start)),
      h('div', { className: 'sb-sides' }, side('away'), side('home')),
    );
  }

  private renderSlip(b: SportsBoard): void {
    if (!this.slip.length) {
      this.slipEl.replaceChildren(
        h('p', { className: 'muted' }, 'Tap a team to add it to your bet slip.'),
      );
      return;
    }
    const quote = slipQuote(this.slip, b.games, this.stake);
    const legs = this.slip.map((p) => {
      const g = b.games.find((x) => x.id === p.gameId)!;
      const team = p.side === 'home' ? g.home : g.away;
      const against = p.side === 'home' ? g.away : g.home;
      return h(
        'div',
        { className: 'sb-leg' },
        h('span', {}, `${team} over ${shortName(against)}`),
        h(
          'span',
          { className: 'sb-price' },
          formatPrice(p.side === 'home' ? g.homePrice : g.awayPrice),
        ),
      );
    });
    const stakes = h(
      'div',
      { className: 'cashier-presets' },
      ...STAKES.map((n) =>
        h(
          'button',
          {
            className: `btn small${n === this.stake ? ' picked' : ''}`,
            disabled: n > this.wallet,
            onclick: () => {
              this.stake = n;
              this.render();
            },
          },
          n.toLocaleString('en-US'),
        ),
      ),
    );
    const kind =
      this.slip.length === 1 ? 'Straight bet' : `${this.slip.length}-pick parlay (all must win)`;
    const affordable = this.stake <= this.wallet && this.stake >= SPORTS_LIMITS.minBet;
    this.slipEl.replaceChildren(
      h(
        'div',
        { className: 'sb-slip-head' },
        `🧾 ${kind}`,
        quote ? ` · ${formatPrice(quote.price)}` : '',
      ),
      ...legs,
      stakes,
      h(
        'div',
        { className: 'cashier-preview' },
        quote
          ? `Bet ${this.stake.toLocaleString('en-US')} → pays ${quote.payout.toLocaleString('en-US')} if it wins`
          : '',
      ),
      h(
        'button',
        {
          className: 'btn sb-place',
          disabled: !affordable || !quote,
          onclick: () => this.bet(this.slip, this.stake),
        },
        affordable ? 'Place bet' : 'Not enough chips',
      ),
    );
  }

  private betRow(bet: SportsBet): HTMLElement {
    const line = resultLine(bet);
    const legs = bet.picks.map((p) => `${shortName(p.team)} ${formatPrice(p.price)}`).join(', ');
    return h(
      'div',
      { className: `sb-bet ${bet.status}` },
      h('span', { className: 'sb-bet-icon' }, line.icon),
      h(
        'span',
        { className: 'sb-bet-text' },
        line.text,
        h('small', {}, `${legs} · bet ${bet.stake.toLocaleString('en-US')}`),
      ),
    );
  }
}

/** The pop-up after logging in (or while playing) when sports bets have been settled. */
export function showSportsResults(parent: HTMLElement, bets: readonly SportsBet[]): void {
  const box = h(
    'div',
    { className: 'panel sb-results' },
    h('h2', {}, resultsHeadline(bets)),
    ...bets.map((b) => {
      const line = resultLine(b);
      return h(
        'div',
        { className: `sb-bet ${b.status}` },
        h('span', { className: 'sb-bet-icon' }, line.icon),
        h('span', { className: 'sb-bet-text' }, line.text),
      );
    }),
    h('button', { className: 'btn', onclick: () => box.remove() }, 'Nice'),
  );
  parent.append(box);
}
