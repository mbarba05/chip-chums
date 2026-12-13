/**
 * The craps table screen: the point, recent rolls, a betting layout of
 * clickable spots, a chip picker, the countdown to the next throw, and a
 * "Throw the dice" button when you're the shooter.
 *
 * A click on a spot places that bet straight away (like putting chips on the
 * felt). When a roll arrives, the screen waits for the 3D dice to land before
 * showing it.
 */
import { replayCraps, type CrapsView } from '@chip-chums/shared';
import type { ServerClock } from '../net/clock';
import {
  DICE_ROLL_MS,
  DIE_FACES,
  SPOTS,
  betFor,
  describeBet,
  resultBanner,
  spotClosed,
  spotKeyOf,
  stakedOn,
  totalOf,
  type SpotKey,
} from './crapsLogic';
import { h } from './dom';
import { burstSize, coinBurst } from './effects';
import {
  ChipPicker,
  chipEl,
  countdown,
  fmt,
  tickCountdowns,
  verifyButton,
  type FairnessProof,
  type TableScreen,
} from './tableKit';
import type { craps } from '@chip-chums/shared';

const HISTORY = 10;

export class CrapsPanel implements TableScreen<CrapsView> {
  readonly el: HTMLElement;
  private readonly title = h('div', { className: 'hd-street' });
  private readonly history = h('div', { className: 'cr-history' });
  private readonly puck = h('div', { className: 'cr-puck' });
  private readonly banner = h('div', { className: 'hd-banner' });
  private readonly seats = h('div', { className: 'hd-seats' });
  private readonly board = h('div', { className: 'cr-board' });
  private readonly cells = new Map<SpotKey, HTMLButtonElement>();
  private readonly picker = new ChipPicker();
  private readonly controls = h('div', { className: 'rl-controls' });
  private readonly riding = h('div', { className: 'cr-riding' });
  private readonly help = h('div', { className: 'hd-help' });
  private readonly verify = verifyButton(() => {
    const p = this.proof();
    if (p) this.onVerify(p);
  });
  private view: CrapsView | null = null;
  /** Everyone's bets before the roll that's tumbling now (shown until the dice land). */
  private betsBefore: CrapsView['bets'] = {};
  private me = '';
  private wallet = 0;
  private rolls: Array<[number, number]> = [];
  private seenRoll: string | null = null;
  private revealAt = 0;
  private revealed = true;

  constructor(
    parent: HTMLElement,
    private readonly sendBets: (bets: craps.CrapsBet[]) => void,
    private readonly sendRoll: () => void,
    private readonly clock: ServerClock,
    private readonly onVerify: (proof: FairnessProof) => void,
    private readonly toast: (message: string) => void,
  ) {
    for (const spot of SPOTS) {
      const el = h(
        'button',
        { className: `cr-cell cr-${spot.key}`, onclick: () => this.place(spot.key) },
        h('b', {}, spot.label),
        h('small', {}, spot.short),
      );
      this.cells.set(spot.key, el);
      this.board.append(el);
    }
    this.el = h(
      'div',
      { className: 'table-screen', hidden: true },
      h(
        'div',
        { className: 'hd-table' },
        this.title,
        h('div', { className: 'cr-top' }, this.puck, this.history),
        this.banner,
      ),
      this.seats,
      h(
        'div',
        { className: 'hd-me' },
        this.board,
        this.riding,
        this.controls,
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
      this.seenRoll = null;
      this.rolls = [];
    }
  }

  /** True while the dice are still tumbling for a roll we already know. */
  get spinning(): boolean {
    return !this.revealed;
  }

  render(view: CrapsView, me: string, wallet: number): void {
    const first = this.view === null;
    const previous = this.view;
    this.view = view;
    this.me = me;
    this.wallet = wallet;
    this.title.textContent = `Craps · Bets ${fmt(view.limits.min)}–${fmt(view.limits.max)}`;
    this.help.textContent =
      'Click a spot to bet (hover for what it pays) · bets ride until they win or lose · Esc to stand up';
    const r = view.lastRoll;
    if (r && r.commitment !== this.seenRoll) {
      this.seenRoll = r.commitment;
      // A roll we watched happen tumbles first; one from before we sat down doesn't.
      this.revealed = first;
      this.betsBefore = previous?.bets ?? {};
      this.revealAt = first ? 0 : performance.now() + DICE_ROLL_MS;
      if (first) this.pushHistory(r.dice);
    }
    this.picker.update(view.limits, wallet);
    this.renderAll();
  }

  tick(): void {
    if (!this.view) return;
    if (!this.revealed && performance.now() >= this.revealAt) {
      this.revealed = true;
      if (this.view.lastRoll) this.pushHistory(this.view.lastRoll.dice);
      this.renderAll();
      const { win, back } = resultBanner(this.view, this.me);
      if (win) coinBurst(this.banner, burstSize(back / 2, back / 2));
    }
    tickCountdowns(this.el, this.clock);
  }

  private renderAll(): void {
    const view = this.view;
    if (!view) return;
    // While the dice tumble, show the table as it was before the roll.
    const point = this.revealed ? view.point : (view.lastRoll?.point ?? view.point);
    this.puck.className = `cr-puck ${point ? 'on' : 'off'}`;
    this.puck.textContent = point ? `ON · ${point}` : 'OFF';
    this.puck.title = point ? `The point is ${point}` : 'Come-out roll: no point yet';
    this.renderSeats(view);
    this.renderBoard(view);
    this.renderControls(view);
    this.renderBanner(view);
  }

  private pushHistory(dice: [number, number]): void {
    this.rolls = [dice, ...this.rolls].slice(0, HISTORY);
    this.history.replaceChildren(
      ...this.rolls.map((d, i) =>
        h(
          'span',
          { className: `cr-roll${i === 0 ? ' latest' : ''}`, title: String(d[0] + d[1]) },
          `${DIE_FACES[d[0] - 1]}${DIE_FACES[d[1] - 1]}`,
        ),
      ),
    );
  }

  private mine(): craps.TableBet[] {
    return this.bets()[this.me] ?? [];
  }

  /** The bets to show: until the dice land, the ones that were down when they were thrown. */
  private bets(): CrapsView['bets'] {
    return this.revealed ? (this.view?.bets ?? {}) : this.betsBefore;
  }

  private place(key: SpotKey): void {
    const view = this.view;
    if (!view) return;
    const closed = spotClosed(key, view, this.mine());
    if (closed) return this.toast(closed);
    const amount = this.picker.value;
    if (amount > this.wallet) return this.toast('Not enough chips for that');
    const bet = betFor(key, amount, this.mine());
    if (bet) this.sendBets([bet]);
  }

  private renderBoard(view: CrapsView): void {
    const mine = this.mine();
    const others = new Set(
      Object.entries(this.bets())
        .filter(([id]) => id !== this.me)
        .flatMap(([, bets]) => bets.map(spotKeyOf)),
    );
    for (const [key, el] of this.cells) {
      const closed = spotClosed(key, view, mine);
      el.classList.toggle('closed', closed !== null);
      el.title = closed ?? SPOTS.find((s) => s.key === key)!.pays;
      el.classList.toggle('others', others.has(key));
      el.querySelector('.rl-chips')?.remove();
      const staked = stakedOn(mine, key);
      if (staked) el.append(h('span', { className: 'rl-chips' }, chipEl(staked)));
    }
  }

  private renderControls(view: CrapsView): void {
    const mine = this.mine();
    this.riding.replaceChildren(
      ...(mine.length
        ? [
            h('span', {}, 'On the table: '),
            ...mine.map((b) =>
              h('span', { className: 'cr-bet' }, `${describeBet(b)} · ${fmt(b.amount)}`),
            ),
          ]
        : []),
    );
    const shooter = view.shooterId === this.me;
    const canThrow = shooter && view.phase === 'betting' && view.rollAt !== null && this.revealed;
    this.controls.replaceChildren(
      this.picker.el,
      h('div', { className: 'rl-totals' }, totalOf(mine) ? `Riding: ${fmt(totalOf(mine))}` : ''),
      shooter
        ? h(
            'button',
            { className: 'btn act call', disabled: !canThrow, onclick: () => this.sendRoll() },
            '🎲 Throw the dice',
          )
        : '',
    );
  }

  private renderBanner(view: CrapsView): void {
    this.banner.classList.remove('win');
    this.verify.hidden = !this.proof();
    if (!this.revealed) {
      this.banner.textContent = 'The dice are rolling…';
      return;
    }
    if (view.phase === 'rolling') {
      const { text, win } = resultBanner(view, this.me);
      this.banner.textContent = text;
      this.banner.classList.toggle('win', win);
      return;
    }
    const shooter = view.seats.find((s) => s?.id === view.shooterId);
    const who =
      view.shooterId === this.me
        ? 'You have the dice'
        : shooter
          ? `${shooter.name ?? '…'} has the dice`
          : 'The dealer has the dice';
    if (view.rollAt !== null)
      this.banner.replaceChildren(`${who} · throwing in `, countdown(view.rollAt));
    else this.banner.textContent = `${who} · place a bet to start the round`;
  }

  private renderSeats(view: CrapsView): void {
    const r = this.revealed && view.phase === 'rolling' ? view.lastRoll : null;
    this.seats.replaceChildren(
      ...view.seats.flatMap((seat) => {
        if (!seat) return [];
        const riding = totalOf(this.bets()[seat.id] ?? []);
        const back = r?.returned[seat.id];
        const lost = r?.lost[seat.id] ?? 0;
        const status =
          back !== undefined && back > 0
            ? `Got ${fmt(back)} back`
            : back !== undefined && lost
              ? `Lost ${fmt(lost)}`
              : riding
                ? `Riding ${fmt(riding)}`
                : '';
        return [
          h(
            'div',
            { className: `hd-seat${seat.id === this.me ? ' me' : ''}` },
            h(
              'div',
              { className: 'hd-name' },
              `${seat.id === view.shooterId ? '🎲 ' : ''}${seat.name ?? '…'}`,
            ),
            h('div', { className: 'hd-stack' }, `🪙 ${fmt(seat.chips)}`),
            h('div', { className: 'hd-status' }, status),
          ),
        ];
      }),
    );
  }

  private proof(): FairnessProof | null {
    const r = this.view?.lastRoll;
    if (!r || !this.revealed) return null;
    return {
      game: 'craps',
      commitment: r.commitment,
      seed: r.seed,
      replay: () => replayCraps({ seed: r.seed, dice: r.dice }),
    };
  }
}
