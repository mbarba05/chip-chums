/**
 * The two mini-games for stealing a car.
 *
 * 1. Pick the lock: a pick slides back and forth along the lock; press Space
 *    (or click) while it's over the gold sweet spot to push each pin up. The
 *    sweet spot shrinks and the pick speeds up pin by pin. Three slips and
 *    the alarm goes off.
 * 2. Hot-wire it: under the dashboard, join each colored wire on the left to
 *    the terminal of the same color on the right (click one, then the
 *    other). Crossing the wrong two sparks; three sparks and the alarm goes
 *    off.
 *
 * Both have a time limit. The result goes to the server, which times them
 * too, so we never report a win sooner than a person could manage.
 */
import { THEFT_MIN_MS, type TheftStage } from '@chip-chums/shared';
import { sound } from '../audio/sound';
import { h } from './dom';

export const PINS = 5;
export const STRIKES = 3;
/** Our own limits, a little inside the server's (it allows 30 s and 25 s). */
export const HEIST_LIMIT_MS: Record<TheftStage, number> = { pick: 22_000, wire: 18_000 };
export const WIRE_COLORS = ['#e8414b', '#4b8bff', '#ffc83d', '#2fae64'];

/** Where the pick is along the lock (0–1) after `t` seconds, bouncing end to end. */
export function pickPosition(t: number, speed: number): number {
  const p = (t * speed) % 2;
  return p < 1 ? p : 2 - p;
}

/** The sweet spot for each pin: narrower and quicker as you go. */
export function pinSpec(
  pin: number,
  random: () => number,
): { center: number; width: number; speed: number } {
  const width = 0.2 - pin * 0.025;
  return { center: width / 2 + random() * (1 - width), width, speed: 0.7 + pin * 0.18 };
}

/** A shuffled order of the wire colors for the right-hand terminals (never all in line). */
export function shuffleTerminals(random: () => number): number[] {
  for (;;) {
    const order = WIRE_COLORS.map((_, i) => i);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [order[i], order[j]] = [order[j]!, order[i]!];
    }
    if (order.some((v, i) => v !== i)) return order;
  }
}

export class HeistPanel {
  readonly el: HTMLElement;
  private readonly title = h('h2', {});
  private readonly hint = h('div', { className: 'cashier-speech' });
  private readonly board = h('div', { className: 'heist-board' });
  private readonly timerBar = h('div', { className: 'heist-timer-fill' });
  private readonly strikesEl = h('div', { className: 'heist-strikes' });
  private stage: TheftStage | null = null;
  private carId = '';
  private startedAt = 0;
  private strikes = 0;
  private done = false;
  private raf = 0;
  private keyHandler: ((e: KeyboardEvent) => void) | null = null;

  constructor(
    parent: HTMLElement,
    /** The mini-game's result for the server. */
    private readonly report: (carId: string, ok: boolean) => void,
    private readonly random: () => number = Math.random,
  ) {
    this.el = h(
      'div',
      { className: 'panel heist', hidden: true },
      h(
        'div',
        { className: 'cashier-head' },
        this.title,
        h('button', { className: 'btn small', onclick: () => this.giveUp() }, '✕'),
      ),
      this.hint,
      h('div', { className: 'heist-timer' }, this.timerBar),
      this.board,
      this.strikesEl,
    );
    parent.append(this.el);
  }

  get open(): boolean {
    return !this.el.hidden;
  }

  get car(): string | null {
    return this.open ? this.carId : null;
  }

  start(carId: string, stage: TheftStage): void {
    this.stop();
    this.carId = carId;
    this.stage = stage;
    this.startedAt = performance.now();
    this.strikes = 0;
    this.done = false;
    this.el.hidden = false;
    this.renderStrikes();
    if (stage === 'pick') this.startPick();
    else this.startWire();
    const tick = () => {
      const left = 1 - (performance.now() - this.startedAt) / HEIST_LIMIT_MS[stage];
      this.timerBar.style.width = `${Math.max(0, left) * 100}%`;
      if (left <= 0 && !this.done) return this.finish(false);
      this.frame?.();
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  /** Close without a result (the alarm went off anyway, or you left). */
  close(): void {
    this.stop();
    this.el.hidden = true;
  }

  private giveUp(): void {
    if (!this.done) this.finish(false);
  }

  private stop(): void {
    cancelAnimationFrame(this.raf);
    if (this.keyHandler) window.removeEventListener('keydown', this.keyHandler, true);
    this.keyHandler = null;
    this.frame = null;
  }

  private frame: (() => void) | null = null;

  private renderStrikes(): void {
    this.strikesEl.textContent = `${'💥'.repeat(this.strikes)}${'⚪'.repeat(STRIKES - this.strikes)}`;
  }

  private strike(): boolean {
    this.strikes++;
    this.renderStrikes();
    this.el.classList.remove('shake');
    void this.el.offsetWidth; // restart the shake
    this.el.classList.add('shake');
    if (this.strikes >= STRIKES) {
      this.finish(false);
      return true;
    }
    return false;
  }

  /** Report the result, but never sooner than a person could do it. */
  private finish(ok: boolean): void {
    if (this.done) return;
    this.done = true;
    const stage = this.stage!;
    const carId = this.carId;
    const wait = ok
      ? Math.max(0, THEFT_MIN_MS[stage] + 150 - (performance.now() - this.startedAt))
      : 0;
    this.hint.textContent = ok
      ? stage === 'pick'
        ? '🔓 Click! The door’s open…'
        : '🔥 Vroom! It’s running!'
      : '🚨 Uh oh…';
    setTimeout(
      () => {
        this.close();
        this.report(carId, ok);
      },
      wait + (ok ? 500 : 250),
    );
  }

  // ------------------------------------------------------------ the lock

  private startPick(): void {
    this.title.textContent = '🔒 Pick the lock';
    this.hint.textContent = 'Press Space (or click) when the pick is over the gold spot';
    const lock = h('div', { className: 'lock' });
    const zone = h('div', { className: 'lock-zone' });
    const pick = h('div', { className: 'lock-pick' });
    const pins = h('div', { className: 'lock-pins' });
    const pinEls = Array.from({ length: PINS }, () => {
      const el = h('div', { className: 'lock-pin' });
      pins.append(el);
      return el;
    });
    lock.append(zone, pick);
    this.board.replaceChildren(pins, lock);
    let pin = 0;
    let spec = pinSpec(0, this.random);
    let pinStart = performance.now();
    const place = () => {
      zone.style.left = `${(spec.center - spec.width / 2) * 100}%`;
      zone.style.width = `${spec.width * 100}%`;
      pinEls.forEach((el, i) => el.classList.toggle('set', i < pin));
      pinEls.forEach((el, i) => el.classList.toggle('next', i === pin));
    };
    place();
    const at = () => pickPosition((performance.now() - pinStart) / 1000, spec.speed);
    this.frame = () => {
      pick.style.left = `${at() * 100}%`;
    };
    const push = () => {
      if (this.done) return;
      if (Math.abs(at() - spec.center) <= spec.width / 2 + 0.01) {
        sound.play('pinSet');
        pin++;
        if (pin >= PINS) {
          place();
          return this.finish(true);
        }
        spec = pinSpec(pin, this.random);
        pinStart = performance.now();
        place();
      } else {
        sound.play('pinMiss');
        this.strike();
      }
    };
    lock.onclick = push;
    this.keyHandler = (e) => {
      if (e.code !== 'Space' || e.repeat) return;
      e.preventDefault();
      e.stopPropagation();
      push();
    };
    window.addEventListener('keydown', this.keyHandler, true);
  }

  // ------------------------------------------------------------ the wires

  private startWire(): void {
    this.title.textContent = '🔌 Hot-wire it';
    this.hint.textContent = 'Join each wire to the terminal of the same color';
    const order = shuffleTerminals(this.random);
    const left = h('div', { className: 'wires left' });
    const right = h('div', { className: 'wires right' });
    const joined = new Set<number>();
    let held: number | null = null;
    const lefts = WIRE_COLORS.map((color, i) => {
      const b = h('button', { className: 'wire', style: `--wire:${color}` });
      b.onclick = () => {
        if (this.done || joined.has(i)) return;
        held = i;
        lefts.forEach((x, j) => x.classList.toggle('held', j === i));
      };
      left.append(b);
      return b;
    });
    order.forEach((colorIndex) => {
      const b = h('button', {
        className: 'wire terminal',
        style: `--wire:${WIRE_COLORS[colorIndex]}`,
      });
      b.onclick = () => {
        if (this.done || held === null || joined.has(colorIndex)) return;
        if (held === colorIndex) {
          joined.add(colorIndex);
          lefts[held]!.classList.add('joined');
          b.classList.add('joined');
          lefts[held]!.classList.remove('held');
          held = null;
          sound.play('pinSet');
          if (joined.size === WIRE_COLORS.length) {
            sound.play('carStart');
            this.finish(true);
          }
        } else {
          sound.play('spark');
          lefts[held]!.classList.remove('held');
          held = null;
          this.strike();
        }
      };
      right.append(b);
    });
    this.board.replaceChildren(
      h('div', { className: 'dash' }, left, h('div', { className: 'dash-gap' }, '⚡'), right),
    );
  }
}
