/**
 * Plinko's playing screen: a bet picker and a DROP button (Space drops too,
 * a few chips a second if you like), what each pocket pays and how often, and
 * a row of your latest pockets. The camera looks at the big board in front of
 * you (see PlinkoVisual), so this screen doesn't draw one; it keeps time with
 * it, telling you where each chip landed as it lands.
 */
import { plinko, replayPlinko, type PlinkoDrop, type PlinkoView } from '@chip-chums/shared';
import { h } from './dom';
import { burstSize, coinBurst } from './effects';
import { ChipPicker, fmt, verifyButton, type FairnessProof, type TableScreen } from './tableKit';
import { FALL_MS, pocketColor } from './plinkoLogic';

/** Give up waiting for a drop to come back (e.g. the server turned it down) after this long. */
const REPLY_TIMEOUT_MS = 3000;
/** How many of your latest pockets the history row shows. */
const HISTORY = 12;

/** "1 in 4096" for a pocket's odds (both sides together). */
function oddsText(k: number): string {
  const p = plinko.pocketOdds()[k]! * (k === plinko.PLINKO_ROWS / 2 ? 1 : 2);
  return `1 in ${fmt(Math.max(1, Math.round(1 / p)))}`;
}

export class PlinkoPanel implements TableScreen<PlinkoView> {
  readonly el: HTMLElement;
  private readonly title = h('div', { className: 'hd-street' });
  private readonly banner = h('div', { className: 'hd-banner' });
  /** Where the coins burst from on a win. */
  private readonly stage = h('div', { className: 'wh-stage' });
  private readonly history = h('div', { className: 'pk-history' });
  private readonly picker = new ChipPicker(() => this.updateButton());
  private readonly dropBtn = h(
    'button',
    { className: 'btn act raise sl-spin', onclick: () => this.drop() },
    'DROP',
  );
  private readonly help = h('div', { className: 'hd-help' });
  private readonly verify = verifyButton(() => {
    const p = this.proof();
    if (p) this.onVerify(p);
  });
  private view: PlinkoView | null = null;
  private wallet = 0;
  /** Drops already accounted for (null: none seen yet, so what's there is from before). */
  private seen: Set<string> | null = null;
  /** My chips still falling, and when each lands (performance.now()). */
  private readonly falling: Array<{ drop: PlinkoDrop; landsAt: number }> = [];
  /** My chips that have landed, newest last. */
  private readonly landed: PlinkoDrop[] = [];
  /** Drops sent and not back yet (when each was sent). */
  private readonly awaiting: number[] = [];
  private lastSent = -Infinity;
  private me = '';

  constructor(
    parent: HTMLElement,
    private readonly send: (bet: number) => void,
    private readonly onVerify: (proof: FairnessProof) => void,
  ) {
    const pays = h(
      'table',
      { className: 'sl-pays' },
      ...plinko.PLINKO_POCKETS.slice(0, plinko.PLINKO_ROWS / 2 + 1).map((m, k) =>
        h(
          'tr',
          {},
          h(
            'td',
            {},
            h('span', { className: 'wh-swatch', style: `background:${pocketColor(m)}` }),
            plinko.pocketLabel(m),
          ),
          h('td', {}, oddsText(k)),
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
        h('div', { className: 'hd-seat' }, h('div', { className: 'hd-name' }, 'Pockets'), pays),
      ),
      h(
        'div',
        { className: 'hd-me' },
        this.stage,
        this.history,
        h('div', { className: 'rl-controls' }, this.picker.el, this.dropBtn),
        h('div', { className: 'hd-foot' }, this.help, this.verify),
      ),
    );
    parent.append(this.el);
    addEventListener('keydown', (e) => {
      if (e.code !== 'Space' || !this.visible || e.repeat) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      e.preventDefault();
      this.drop();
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
      this.falling.length = 0;
      this.landed.length = 0;
      this.awaiting.length = 0;
      this.history.replaceChildren();
    }
  }

  /** True while a chip of mine is still falling (so the chip count waits for it to land). */
  get spinning(): boolean {
    return this.falling.length > 0 || this.awaiting.length > 0;
  }

  render(view: PlinkoView, me: string, wallet: number): void {
    this.me = me;
    this.view = view;
    this.wallet = wallet;
    this.title.textContent = `Plinko · Drops ${fmt(view.limits.min)}–${fmt(view.limits.max)}`;
    this.help.textContent =
      'Drop a chip: it lands in a pocket and pays your bet times what’s on it · Space drops · Esc to step away';
    this.picker.update(view.limits, wallet);
    const first = this.seen === null;
    const seen = (this.seen ??= new Set());
    const mine = view.occupant?.id === me;
    for (const d of view.drops) {
      if (seen.has(d.commitment)) continue;
      seen.add(d.commitment);
      if (first || !mine) continue;
      this.awaiting.shift();
      this.falling.push({ drop: d, landsAt: performance.now() + FALL_MS });
    }
    if (first) this.renderBanner();
    this.updateButton();
  }

  tick(): void {
    const now = performance.now();
    let changed = false;
    while (this.awaiting.length && now - this.awaiting[0]! > REPLY_TIMEOUT_MS) {
      this.awaiting.shift();
      changed = true;
    }
    for (let i = 0; i < this.falling.length;) {
      const f = this.falling[i]!;
      if (now < f.landsAt) {
        i++;
        continue;
      }
      this.falling.splice(i, 1);
      this.landed.push(f.drop);
      if (this.landed.length > HISTORY) this.landed.shift();
      const d = f.drop;
      if (d.payout > d.bet) coinBurst(this.stage, burstSize(d.payout - d.bet, d.bet));
      changed = true;
    }
    if (changed) {
      this.renderBanner();
      this.renderHistory();
      this.updateButton();
    }
  }

  private drop(): void {
    const bet = this.picker.value;
    const now = performance.now();
    if (!this.view || bet > this.wallet || now - this.lastSent < plinko.PLINKO_GAP_MS + 30) return;
    if (this.view.occupant && this.view.occupant.id !== this.me) return;
    this.lastSent = now;
    this.awaiting.push(now);
    // What's still to land comes out of the wallet we were given, so don't overspend.
    this.wallet -= bet;
    this.send(bet);
    if (!this.landed.length) this.banner.textContent = 'Down it goes…';
    this.updateButton();
  }

  private renderBanner(): void {
    const d = this.landed.at(-1);
    if (!d) {
      this.banner.textContent = 'Pick a bet and drop a chip!';
      this.banner.classList.remove('win');
      this.verify.hidden = true;
      return;
    }
    const label = plinko.pocketLabel(d.multiplier);
    const won = d.payout > d.bet;
    this.banner.textContent =
      d.payout === 0
        ? `${label}: nothing back. Drop another!`
        : won
          ? `${label}! You win ${fmt(d.payout)}`
          : `${label}: ${fmt(d.payout)} back`;
    this.banner.classList.toggle('win', won);
    this.verify.hidden = false;
  }

  private renderHistory(): void {
    this.history.replaceChildren(
      ...this.landed.map((d) =>
        h(
          'span',
          { className: 'pk-pocket', style: `background:${pocketColor(d.multiplier)}` },
          plinko.pocketLabel(d.multiplier),
        ),
      ),
    );
  }

  private updateButton(): void {
    this.dropBtn.disabled = !this.view || this.picker.value > this.wallet;
    this.dropBtn.textContent = `DROP ${fmt(this.picker.value)}`;
  }

  private proof(): FairnessProof | null {
    const d = this.landed.at(-1);
    if (!d) return null;
    return {
      game: 'plinko',
      commitment: d.commitment,
      seed: d.seed,
      replay: () => replayPlinko({ seed: d.seed, path: d.path }),
    };
  }
}
