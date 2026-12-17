/**
 * The race book's screen: the race (the same drawing as the big screen and
 * the TVs), the runners with their odds to pick from, a chip picker, and your
 * bets on this race. Bets close as the gates open; you're paid when the last
 * horse is home.
 */
import { horses, replayHorses, type HorsesView } from '@chip-chums/shared';
import type { ServerClock } from '../net/clock';
import { h } from './dom';
import { burstSize, coinBurst } from './effects';
import { drawRace, msRunning, msToGates, oddsText } from './horsesLogic';
import { ChipPicker, fmt, verifyButton, type FairnessProof, type TableScreen } from './tableKit';

const W = 640;
const H = 300;

export class HorsesPanel implements TableScreen<HorsesView> {
  readonly el: HTMLElement;
  private readonly title = h('div', { className: 'hd-street' });
  private readonly banner = h('div', { className: 'hd-banner' });
  private readonly canvas = h('canvas', { className: 'hr-screen', width: W * 2, height: H * 2 });
  private readonly runners = h('div', { className: 'hr-runners' });
  private readonly picker = new ChipPicker(() => this.updateButton());
  private readonly betBtn = h(
    'button',
    { className: 'btn act raise', onclick: () => this.bet() },
    'BET',
  );
  private readonly mine = h('div', { className: 'hr-mine' });
  private readonly help = h('div', { className: 'hd-help' });
  private readonly verify = verifyButton(() => {
    const p = this.proof();
    if (p) this.onVerify(p);
  });
  private view: HorsesView | null = null;
  private me = '';
  private wallet = 0;
  private chosen = 0;
  /** The race whose payout we've cheered (so it happens once). */
  private cheered = -1;

  constructor(
    parent: HTMLElement,
    private readonly send: (runner: number, amount: number) => void,
    private readonly clock: ServerClock,
    private readonly onVerify: (proof: FairnessProof) => void,
  ) {
    this.el = h(
      'div',
      { className: 'table-screen hr', hidden: true },
      h('div', { className: 'hd-table' }, this.title, this.banner),
      h(
        'div',
        { className: 'hd-me hr-me' },
        this.canvas,
        this.runners,
        h('div', { className: 'rl-controls' }, this.picker.el, this.betBtn),
        this.mine,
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
    if (!visible) this.view = null;
  }

  /** While our horses are running, the chip count waits for the finish. */
  get spinning(): boolean {
    const v = this.view;
    return !!v && !!v.bets[this.me] && v.phase !== 'betting' && !v.returned;
  }

  render(view: HorsesView, me: string, wallet: number): void {
    const newRace = view.race !== this.view?.race;
    this.view = view;
    this.me = me;
    this.wallet = wallet;
    this.title.textContent = `Chip Downs · Race ${view.race % 1000} · Bets ${fmt(view.limits.min)}–${fmt(view.limits.max)}`;
    this.help.textContent =
      'Pick a horse, pick a chip, bet · Watch it run live at Chip Downs, out the back door past the cashier, and bet at the Track Window there · Esc to step away';
    this.picker.update(view.limits, wallet);
    if (newRace) this.renderRunners();
    this.renderMine();
    this.renderBanner();
    this.updateButton();
  }

  tick(): void {
    const v = this.view;
    if (!v) return;
    drawRace(this.canvas.getContext('2d')!, W * 2, H * 2, v, this.clock.now());
    this.renderBanner();
    this.updateButton();
    const won = v.returned?.[this.me] ?? 0;
    if (v.returned && won > 0 && this.cheered !== v.race) {
      this.cheered = v.race;
      const staked = (v.bets[this.me] ?? []).reduce((a, b) => a + b.amount, 0);
      coinBurst(this.canvas, burstSize(won - staked, staked));
    }
  }

  private renderRunners(): void {
    const v = this.view!;
    this.runners.replaceChildren(
      ...v.field.map((r, i) =>
        h(
          'button',
          {
            className: `hr-runner${i === this.chosen ? ' picked' : ''}`,
            onclick: () => {
              this.chosen = i;
              this.renderRunners();
              this.updateButton();
            },
          },
          h('span', { className: 'hr-num', style: `background:${r.silks}` }, String(i + 1)),
          h('span', { className: 'hr-name' }, r.name),
          h('span', { className: 'hr-odds' }, oddsText(r.pays)),
        ),
      ),
    );
  }

  private renderMine(): void {
    const v = this.view!;
    const bets = v.bets[this.me] ?? [];
    this.mine.replaceChildren(
      ...(bets.length
        ? bets.map((b) =>
            h(
              'span',
              { className: 'hr-bet' },
              `#${b.runner + 1} ${v.field[b.runner]!.name}: ${fmt(b.amount)}`,
            ),
          )
        : [h('span', { className: 'hr-none' }, 'No bets on this race yet')]),
    );
  }

  private renderBanner(): void {
    const v = this.view;
    if (!v) return;
    const now = this.clock.now();
    const toGates = msToGates(v, now);
    const bets = v.bets[this.me] ?? [];
    let text: string;
    let win = false;
    if (toGates > 0) text = `Bets close in ${Math.ceil(toGates / 1000)}s`;
    else if (!v.returned || msRunning(v, now) < horses.RACE_OVER_MS) text = 'And they’re off!';
    else if (!bets.length) text = 'Bets open again for the next race';
    else {
      const back = v.returned[this.me] ?? 0;
      win = back > 0;
      text = win ? `Your horse won! You get ${fmt(back)}` : 'Not this time. Next race soon!';
    }
    this.banner.textContent = text;
    this.banner.classList.toggle('win', win);
    this.verify.hidden = !v.returned;
  }

  private updateButton(): void {
    const v = this.view;
    const open = !!v && msToGates(v, this.clock.now()) > 0;
    const amount = this.picker.value;
    this.betBtn.disabled = !open || amount > this.wallet;
    this.betBtn.textContent = v ? `BET ${fmt(amount)} ON #${this.chosen + 1}` : 'BET';
  }

  private bet(): void {
    const v = this.view;
    if (!v || msToGates(v, this.clock.now()) <= 0 || this.picker.value > this.wallet) return;
    this.send(this.chosen, this.picker.value);
  }

  private proof(): FairnessProof | null {
    const v = this.view;
    if (!v?.run) return null;
    const run = v.run;
    return {
      game: 'horses',
      commitment: run.commitment,
      seed: run.seed,
      replay: () => replayHorses({ seed: run.seed, race: v.race, order: run.order }),
    };
  }
}
