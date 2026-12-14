/**
 * The prize wheel's playing screen: a bet picker, what each slice pays, and
 * the result once the big wheel in front of you (see WheelVisual) has
 * stopped. The camera looks at that wheel, so this screen doesn't draw one;
 * it just keeps time with it. Space spins.
 */
import { replayWheel, wheel, type WheelView } from '@chip-chums/shared';
import { h } from './dom';
import { burstSize, coinBurst } from './effects';
import { ChipPicker, fmt, verifyButton, type FairnessProof, type TableScreen } from './tableKit';
import { WHEEL_TURN_MS, sliceColor } from './wheelLogic';

/** Give up waiting for a result (e.g. the server refused the spin) after this long. */
const RESULT_TIMEOUT_MS = 3000;

export class WheelPanel implements TableScreen<WheelView> {
  readonly el: HTMLElement;
  private readonly title = h('div', { className: 'hd-street' });
  private readonly banner = h('div', { className: 'hd-banner' });
  /** Where the coins burst from on a win. */
  private readonly stage = h('div', { className: 'wh-stage' });
  private readonly picker = new ChipPicker(() => this.updateButton());
  private readonly spinBtn = h(
    'button',
    { className: 'btn act raise sl-spin', onclick: () => this.spin() },
    'SPIN',
  );
  private readonly help = h('div', { className: 'hd-help' });
  private readonly verify = verifyButton(() => {
    const p = this.proof();
    if (p) this.onVerify(p);
  });
  private view: WheelView | null = null;
  private wallet = 0;
  private seen: string | null = null;
  /** When the wheel we're watching started turning to the latest result. */
  private turn: number | null = null;
  /** Spin sent, result not back yet. */
  private awaitingSince: number | null = null;
  /** The result on screen is from before we stepped up. */
  private stale = false;

  constructor(
    parent: HTMLElement,
    private readonly send: (bet: number) => void,
    private readonly onVerify: (proof: FairnessProof) => void,
  ) {
    const counts = new Map<number, number>();
    for (const m of wheel.WHEEL_SLICES) counts.set(m, (counts.get(m) ?? 0) + 1);
    const pays = h(
      'table',
      { className: 'sl-pays' },
      ...[...counts.entries()]
        .sort((a, b) => b[0] - a[0])
        .map(([m, n]) =>
          h(
            'tr',
            {},
            h(
              'td',
              {},
              h('span', { className: 'wh-swatch', style: `background:${sliceColor(m)}` }),
              wheel.sliceLabel(m),
            ),
            h('td', {}, `${n} of ${wheel.WHEEL_SLICES.length}`),
          ),
        ),
    );
    this.el = h(
      'div',
      { className: 'table-screen', hidden: true },
      h('div', { className: 'hd-table' }, this.title, this.banner),
      h(
        'div',
        { className: 'hd-seats sl-side' },
        h('div', { className: 'hd-seat' }, h('div', { className: 'hd-name' }, 'Slices'), pays),
      ),
      h(
        'div',
        { className: 'hd-me' },
        this.stage,
        h('div', { className: 'rl-controls' }, this.picker.el, this.spinBtn),
        h('div', { className: 'hd-foot' }, this.help, this.verify),
      ),
    );
    parent.append(this.el);
    addEventListener('keydown', (e) => {
      if (e.code !== 'Space' || !this.visible || e.repeat) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      e.preventDefault();
      this.spin();
    });
  }

  get visible(): boolean {
    return !this.el.hidden;
  }

  show(visible: boolean): void {
    this.el.hidden = !visible;
    if (!visible) {
      this.view = null;
      this.seen = null;
      this.turn = null;
      this.awaitingSince = null;
    }
  }

  /** True while the wheel is still turning (so the chip count waits for it to stop). */
  get spinning(): boolean {
    return this.turn !== null || this.awaitingSince !== null;
  }

  render(view: WheelView, _me: string, wallet: number): void {
    const first = this.view === null;
    this.view = view;
    this.wallet = wallet;
    this.title.textContent = `Prize Wheel · Spins ${fmt(view.limits.min)}–${fmt(view.limits.max)}`;
    this.help.textContent =
      'Win your bet times the slice it stops on · Space to spin · Esc to step away';
    this.picker.update(view.limits, wallet);
    const r = view.lastResult;
    if (r && r.commitment !== this.seen) {
      this.seen = r.commitment;
      this.stale = first;
      this.awaitingSince = null;
      if (!first) {
        this.turn = performance.now();
        this.banner.textContent = 'Round and round…';
        this.banner.classList.remove('win');
      }
    }
    if (!this.spinning) this.renderBanner();
    this.updateButton();
  }

  tick(): void {
    const now = performance.now();
    if (this.awaitingSince !== null) {
      if (now - this.awaitingSince > RESULT_TIMEOUT_MS) {
        this.awaitingSince = null;
        this.renderBanner();
        this.updateButton();
      }
      return;
    }
    if (this.turn === null || now - this.turn < WHEEL_TURN_MS) return;
    this.turn = null;
    this.renderBanner();
    this.updateButton();
    const r = this.view?.lastResult;
    if (r && r.payout > r.bet) coinBurst(this.stage, burstSize(r.payout - r.bet, r.bet));
  }

  private spin(): void {
    const bet = this.picker.value;
    if (!this.view || this.spinning || bet > this.wallet) return;
    this.banner.textContent = 'Good luck!';
    this.banner.classList.remove('win');
    this.send(bet);
    this.awaitingSince = performance.now();
    this.updateButton();
  }

  private renderBanner(): void {
    const r = this.view?.lastResult;
    if (!r || this.stale) {
      this.banner.textContent = 'Pick a bet and spin!';
      this.verify.hidden = true;
      return;
    }
    const label = wheel.sliceLabel(r.multiplier);
    const won = r.payout > r.bet;
    this.banner.textContent =
      r.payout === 0
        ? `${label}: nothing back. Spin again!`
        : won
          ? `${label}! You win ${fmt(r.payout)}`
          : `${label}: ${fmt(r.payout)} back`;
    this.banner.classList.toggle('win', won);
    this.verify.hidden = false;
  }

  private updateButton(): void {
    this.spinBtn.disabled = !this.view || this.spinning || this.picker.value > this.wallet;
    this.spinBtn.textContent = `SPIN ${fmt(this.picker.value)}`;
  }

  private proof(): FairnessProof | null {
    const r = this.view?.lastResult;
    if (!r || this.spinning) return null;
    return {
      game: 'wheel',
      commitment: r.commitment,
      seed: r.seed,
      replay: () => replayWheel({ seed: r.seed, slice: r.slice }),
    };
  }
}
