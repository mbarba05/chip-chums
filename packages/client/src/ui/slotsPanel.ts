/**
 * The slot machine screen: three reels that spin and stop, one after another,
 * on the exact strip positions the server rolled; a bet picker; and the pay
 * table. Space spins.
 */
import { replaySlots, slots, type SlotsView } from '@chip-chums/shared';
import { h } from './dom';
import { burstSize, coinBurst } from './effects';
import {
  REEL_COPIES,
  REEL_STOP_MS,
  SYMBOL_ICONS,
  payTable,
  reelOffset,
  reelSymbols,
} from './slotsLogic';
import { ChipPicker, fmt, verifyButton, type FairnessProof, type TableScreen } from './tableKit';

const ROW_PX = 84;
/** The server refuses spins closer together than this. */
const COOLDOWN_MS = 1300;
/** Height of one full copy of the strip. */
const STRIP_PX = slots.REEL_STRIP.length * ROW_PX;
/** Give up waiting for a result (e.g. the server refused the spin) after this long. */
const RESULT_TIMEOUT_MS = 3000;

export class SlotsPanel implements TableScreen<SlotsView> {
  readonly el: HTMLElement;
  private readonly title = h('div', { className: 'hd-street' });
  private readonly banner = h('div', { className: 'hd-banner' });
  private readonly reels: HTMLElement[] = [];
  private readonly machine: HTMLElement;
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
  private view: SlotsView | null = null;
  private wallet = 0;
  private seen: string | null = null;
  private stops: [number, number, number] = [0, 0, 0];
  private spinningUntil = 0;
  private lastSpinAt = 0;
  private revealed = true;
  /** Spin sent, result not back yet. */
  private awaiting = false;
  /** The result on screen is from before we sat down. */
  private stale = false;

  constructor(
    parent: HTMLElement,
    private readonly send: (bet: number) => void,
    private readonly onVerify: (proof: FairnessProof) => void,
  ) {
    const symbols = reelSymbols();
    for (let i = 0; i < 3; i++) {
      const strip = h(
        'div',
        { className: 'sl-strip' },
        ...symbols.map((s) => h('div', { className: `sl-sym ${s}` }, SYMBOL_ICONS[s])),
      );
      this.reels.push(strip);
    }
    this.machine = h(
      'div',
      { className: 'sl-machine' },
      h(
        'div',
        { className: 'sl-window' },
        ...this.reels.map((s) => h('div', { className: 'sl-reel' }, s)),
        h('div', { className: 'sl-line' }),
      ),
    );
    const table = h(
      'table',
      { className: 'sl-pays' },
      ...payTable().map(([combo, x]) => h('tr', {}, h('td', {}, combo), h('td', {}, `×${x}`))),
    );
    this.el = h(
      'div',
      { className: 'table-screen', hidden: true },
      h('div', { className: 'hd-table' }, this.title, this.banner),
      h(
        'div',
        { className: 'hd-seats sl-side' },
        h('div', { className: 'hd-seat' }, h('div', { className: 'hd-name' }, 'Pays'), table),
      ),
      h(
        'div',
        { className: 'hd-me' },
        this.machine,
        h('div', { className: 'rl-controls' }, this.picker.el, this.spinBtn),
        h('div', { className: 'hd-foot' }, this.help, this.verify),
      ),
    );
    parent.append(this.el);
    this.setReels(this.stops, 0);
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
    }
  }

  /** True while the reels are still turning for a result we already know. */
  get spinning(): boolean {
    return !this.revealed;
  }

  render(view: SlotsView, _me: string, wallet: number): void {
    const first = this.view === null;
    this.view = view;
    this.wallet = wallet;
    this.title.textContent = `Slots · Bets ${fmt(view.limits.min)}–${fmt(view.limits.max)}`;
    this.help.textContent =
      'Line up three on the middle row · Space to spin · drag to look round · Esc to stand up';
    this.picker.update(view.limits, wallet);

    const r = view.lastResult;
    if (r && r.commitment !== this.seen) {
      this.seen = r.commitment;
      this.stale = first;
      if (first) {
        this.stops = r.stops;
        this.setReels(r.stops, 0);
        this.revealed = true;
      } else {
        this.animateTo(r.stops);
      }
    }
    if (this.revealed) this.renderBanner();
    this.updateButton();
  }

  tick(): void {
    if (!this.view || this.revealed || performance.now() < this.spinningUntil) return;
    this.revealed = true;
    if (this.awaiting) {
      // No result came back: put the reels back where they were.
      this.awaiting = false;
      this.setReels(this.stops, 0);
      this.renderBanner();
      this.updateButton();
      return;
    }
    this.renderBanner();
    this.updateButton();
    const r = this.view.lastResult;
    if (r && r.payout > 0) {
      this.machine.classList.add('won');
      coinBurst(this.machine, burstSize(r.payout - r.bet, r.bet));
    }
  }

  private spin(): void {
    const bet = this.picker.value;
    const now = performance.now();
    if (!this.view || !this.revealed || now - this.lastSpinAt < COOLDOWN_MS || bet > this.wallet)
      return;
    this.lastSpinAt = now;
    this.machine.classList.remove('won');
    this.banner.textContent = 'Good luck!';
    this.banner.classList.remove('win');
    this.send(bet);
    // Start the reels turning straight away; they settle when the result arrives.
    this.reels.forEach((strip) => {
      strip.style.transition = 'transform 2.4s linear';
      strip.style.transform = `translateY(${reelOffset(0, REEL_COPIES - 1, ROW_PX)}px)`;
    });
    this.revealed = false;
    this.awaiting = true;
    this.spinningUntil = now + RESULT_TIMEOUT_MS;
  }

  private animateTo(stops: [number, number, number]): void {
    this.revealed = false;
    this.awaiting = false;
    this.machine.classList.remove('won');
    this.stops = stops;
    // Jump each reel back to the first copy (looks identical), then roll down to the last copy.
    this.reels.forEach((strip, i) => {
      const current = new DOMMatrix(getComputedStyle(strip).transform).m42;
      strip.style.transition = 'none';
      strip.style.transform = `translateY(${current % STRIP_PX}px)`;
      void strip.offsetHeight; // apply the jump before starting the transition
      strip.style.transition = `transform ${REEL_STOP_MS[i]}ms cubic-bezier(0.2, 0.7, 0.25, 1.04)`;
      strip.style.transform = `translateY(${reelOffset(stops[i]!, REEL_COPIES - 1, ROW_PX)}px)`;
    });
    this.spinningUntil = performance.now() + REEL_STOP_MS[2];
  }

  private setReels(stops: readonly number[], copy: number): void {
    this.reels.forEach((strip, i) => {
      strip.style.transition = 'none';
      strip.style.transform = `translateY(${reelOffset(stops[i]!, copy, ROW_PX)}px)`;
    });
  }

  private renderBanner(): void {
    const r = this.view?.lastResult;
    if (!r || !this.view || this.stale) {
      this.banner.textContent = 'Pick a bet and spin!';
      this.verify.hidden = true;
      return;
    }
    const won = r.payout > 0;
    this.banner.textContent = won ? `${r.label} You win ${fmt(r.payout)}` : 'No luck. Spin again!';
    this.banner.classList.toggle('win', won);
    this.verify.hidden = false;
  }

  private updateButton(): void {
    this.spinBtn.disabled = !this.view || !this.revealed || this.picker.value > this.wallet;
    this.spinBtn.textContent = `SPIN ${fmt(this.picker.value)}`;
  }

  private proof(): FairnessProof | null {
    const r = this.view?.lastResult;
    if (!r || !this.revealed) return null;
    return {
      game: 'slots',
      commitment: r.commitment,
      seed: r.seed,
      replay: () => replaySlots({ seed: r.seed, stops: r.stops }),
    };
  }
}
