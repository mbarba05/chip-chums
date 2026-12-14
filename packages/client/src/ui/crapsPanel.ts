/**
 * The craps table screen: the point, recent rolls, a betting layout of
 * clickable spots, a chip picker, the countdown to the next throw, and a
 * "Throw the dice" button when you're the shooter.
 *
 * A click on a spot places that bet straight away (like putting chips on the
 * felt). The layout has three tabs (line bets, numbers, props), and your bets
 * on the table are listed below it: click ✕ to take one down, or + to add
 * odds to a come bet on its number. When a roll arrives, the screen waits for the 3D dice to land before
 * showing it.
 */
import { craps as rules, replayCraps, type CrapsView } from '@chip-chums/shared';
import type { ServerClock } from '../net/clock';
import {
  DICE_ROLL_MS,
  DIE_FACES,
  HOPS,
  SEAT_CHIP_COLORS,
  SPOTS,
  TABS,
  betFor,
  comeOddsRoom,
  hopLabel,
  describeBet,
  resultBanner,
  spotClosed,
  spotKeyOf,
  stakedOn,
  totalOf,
  type SpotKey,
  type Tab,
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
  private readonly tabs = h('div', { className: 'cashier-tabs cr-tabs' });
  private readonly tabButtons = new Map<Tab, HTMLButtonElement>();
  private tab: Tab = 'line';
  private readonly hop = h('select', { className: 'cr-hop' });
  private readonly working = h('input', { type: 'checkbox' });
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
    private readonly sendRemove: (spot: string) => void,
    private readonly sendWorking: (working: boolean) => void,
  ) {
    for (const [tab, name] of TABS) {
      const b = h('button', { className: 'btn small', onclick: () => this.showTab(tab) }, name);
      this.tabButtons.set(tab, b);
      this.tabs.append(b);
    }
    for (const spot of SPOTS) {
      const el = h(
        'button',
        {
          className: `cr-cell cr-${spot.key} tab-${spot.tab}`,
          onclick: () => this.place(spot.key),
        },
        h('b', {}, spot.label),
        h('small', {}, spot.short),
      );
      this.cells.set(spot.key, el);
      this.board.append(el);
    }
    // Hop bets: pick the exact dice, then place.
    for (const d of HOPS) this.hop.append(h('option', { value: `${d[0]}${d[1]}` }, hopLabel(d)));
    this.board.append(
      h(
        'div',
        { className: 'cr-hop-row tab-props' },
        this.hop,
        h('button', { className: 'btn small', onclick: () => this.placeHop() }, 'Hop'),
      ),
    );
    this.working.onchange = () => this.sendWorking(this.working.checked);
    this.showTab('line');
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
        this.tabs,
        this.board,
        h(
          'label',
          {
            className: 'cr-working',
            title:
              'Place, buy and hardway bets (and odds on come bets) usually sit out come-out rolls',
          },
          this.working,
          'My bets are working on the come-out',
        ),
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

  private showTab(tab: Tab): void {
    this.tab = tab;
    this.board.dataset.tab = tab;
    for (const [t, b] of this.tabButtons) b.classList.toggle('picked', t === tab);
  }

  private placeHop(): void {
    const view = this.view;
    if (!view || view.phase !== 'betting') return this.toast('Wait for the dice to settle');
    const [a, b] = [...this.hop.value].map(Number) as [number, number];
    const amount = this.picker.value;
    if (amount > this.wallet) return this.toast('Not enough chips for that');
    this.sendBets([{ type: 'hop', dice: [a, b], amount }]);
  }

  /** + on a come bet on its number: odds behind it, up to the 3-4-5x limit. */
  private addComeOdds(bet: craps.TableBet): void {
    if ((bet.type !== 'come' && bet.type !== 'dontCome') || !bet.point) return;
    const room = comeOddsRoom(bet, this.mine());
    const amount = Math.min(this.picker.value, room);
    if (amount <= 0) return this.toast('That bet already has all the odds it can take');
    if (amount > this.wallet) return this.toast('Not enough chips for that');
    this.sendBets([{ type: 'odds', on: bet.type, point: bet.point, amount }]);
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
            ...mine.map((b) => {
              const open = view.phase === 'betting' && this.revealed;
              const canRemove = open && rules.removalError(b, view.point) === null;
              const canOdds = open && comeOddsRoom(b, mine) > 0;
              return h(
                'span',
                { className: 'cr-bet' },
                `${describeBet(b)} · ${fmt(b.amount)}`,
                canOdds
                  ? h(
                      'button',
                      {
                        className: 'cr-mini',
                        title: 'Add odds',
                        onclick: () => this.addComeOdds(b),
                      },
                      '+',
                    )
                  : null,
                canRemove
                  ? h(
                      'button',
                      {
                        className: 'cr-mini',
                        title: 'Take it down',
                        onclick: () => this.sendRemove(rules.spotOf(b)),
                      },
                      '✕',
                    )
                  : null,
              );
            }),
          ]
        : []),
    );
    this.working.checked = view.working[this.me] ?? false;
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
      ...view.seats.flatMap((seat, i) => {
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
              // Their chip color on the felt.
              h('span', {
                className: 'cr-chip',
                style: `background: ${SEAT_CHIP_COLORS[i % SEAT_CHIP_COLORS.length]}`,
              }),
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
