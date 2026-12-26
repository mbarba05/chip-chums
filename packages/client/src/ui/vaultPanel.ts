/**
 * Cracking the bank's vault. Three numbers, by feel: turn the dial (A and D, the arrows, or the
 * buttons) with your ear to the door. The needle climbs as you near the right number; press
 * Space on it to set it. Three slips, or too long about it, and the alarm goes off.
 */
import { VAULT_CRACK_MS } from '@chip-chums/shared';
import { sound } from '../audio/sound';
import { h } from './dom';

export const DIAL = 100;
export const COMBO = 3;
export const SLIPS = 3;
/** This near the number counts. */
export const CLOSE_ENOUGH = 1.5;
/** You start to hear something this far off. */
const EARSHOT = 14;
/** A bit inside the server's limit (ms). */
const LIMIT_MS = VAULT_CRACK_MS.max - 5000;
/** Turning (numbers a second): gently at first, then quicker the longer you hold it. */
const TURN = { slow: 7, fast: 34, after: 0.9 };

/** How far apart two numbers are, the short way round the dial. */
export function dialGap(a: number, b: number): number {
  const d = Math.abs(a - b) % DIAL;
  return Math.min(d, DIAL - d);
}
/** The needle: 0 out of earshot to 1 right on it. */
export const needleAt = (dial: number, number: number): number =>
  Math.max(0, 1 - dialGap(dial, number) / EARSHOT);
/** Three numbers, each a fair turn from the last. */
export function newCombo(random: () => number): number[] {
  const out: number[] = [];
  let from = 0;
  while (out.length < COMBO) {
    from = Math.floor(from + 20 + random() * (DIAL - 40)) % DIAL;
    out.push(from);
  }
  return out;
}

export class VaultPanel {
  private readonly el: HTMLElement;
  private readonly hint = h('div', { className: 'cashier-speech' });
  private readonly timer = h('div', { className: 'heist-timer-fill' });
  private readonly dial = h('div', { className: 'vault-dial' });
  private readonly reading = h('div', { className: 'vault-number' });
  private readonly needle = h('div', { className: 'vault-needle-fill' });
  private readonly pins = h('div', { className: 'vault-set' });
  private readonly slipsEl = h('div', { className: 'heist-strikes' });
  private combo: number[] = [];
  private set = 0;
  private slips = 0;
  private at = 0;
  /** Which way it's being turned, and for how long. */
  private way = 0;
  private held = 0;
  private startedAt = 0;
  private last = 0;
  private done = false;
  private raf = 0;

  constructor(
    parent: HTMLElement,
    private readonly report: (ok: boolean) => void,
    private readonly random: () => number = Math.random,
  ) {
    const turn = (way: number, label: string) => {
      const b = h('button', { className: 'btn vault-turn' }, label);
      b.onpointerdown = (e) => {
        e.preventDefault();
        this.turn(way);
      };
      b.onpointerup = b.onpointerleave = () => this.turn(0);
      return b;
    };
    for (let i = 0; i < DIAL; i += 5)
      this.dial.append(
        h(
          'span',
          { className: 'vault-mark', style: `rotate:${(i / DIAL) * 360}deg` },
          i % 10 ? '·' : String(i),
        ),
      );
    this.el = h(
      'div',
      { className: 'panel heist vault', hidden: true },
      h(
        'div',
        { className: 'cashier-head' },
        h('h2', {}, '🔐 Crack the vault'),
        h('button', { className: 'btn small', onclick: () => this.finish(false) }, '✕'),
      ),
      this.hint,
      h('div', { className: 'heist-timer' }, this.timer),
      h(
        'div',
        { className: 'vault-face' },
        turn(-1, '◀'),
        h('div', { className: 'vault-ring' }, this.dial, this.reading),
        turn(1, '▶'),
      ),
      h('div', { className: 'vault-needle' }, this.needle),
      this.pins,
      h('button', { className: 'btn', onclick: () => this.press() }, 'Set it (Space)'),
      this.slipsEl,
    );
    parent.append(this.el);
  }

  get open(): boolean {
    return !this.el.hidden;
  }

  start(): void {
    this.close();
    this.combo = newCombo(this.random);
    this.set = this.slips = this.at = this.way = this.held = 0;
    this.done = false;
    this.startedAt = this.last = performance.now();
    this.hint.textContent =
      'A and D turn the dial. The needle climbs as you get near; Space sets it';
    this.el.hidden = false;
    this.show();
    window.addEventListener('keydown', this.onKey, true);
    window.addEventListener('keyup', this.onKeyUp, true);
    window.addEventListener('blur', this.letGo);
    const tick = () => {
      this.raf = requestAnimationFrame(tick);
      this.frame();
    };
    this.raf = requestAnimationFrame(tick);
  }

  /** Shut it, without a result. */
  close(): void {
    cancelAnimationFrame(this.raf);
    window.removeEventListener('keydown', this.onKey, true);
    window.removeEventListener('keyup', this.onKeyUp, true);
    window.removeEventListener('blur', this.letGo);
    this.el.hidden = true;
  }

  private turn(way: number): void {
    if (way !== this.way) this.held = 0;
    this.way = way;
  }

  private readonly letGo = () => this.turn(0);

  private static wayOf(code: string): number {
    if (code === 'KeyA' || code === 'ArrowLeft') return -1;
    return code === 'KeyD' || code === 'ArrowRight' ? 1 : 0;
  }

  private readonly onKey = (e: KeyboardEvent) => {
    const way = VaultPanel.wayOf(e.code);
    if (!way && e.code !== 'Space' && e.code !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    if (e.repeat) return;
    if (way) this.turn(way);
    else if (e.code === 'Space') this.press();
    else this.finish(false);
  };

  private readonly onKeyUp = (e: KeyboardEvent) => {
    // (Let go of one with the other still down: carry on the other way.)
    if (VaultPanel.wayOf(e.code) === this.way) this.turn(0);
  };

  private frame(): void {
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    if (this.done) return;
    const left = 1 - (now - this.startedAt) / LIMIT_MS;
    this.timer.style.width = `${Math.max(0, left) * 100}%`;
    if (left <= 0) return this.finish(false);
    if (this.way) {
      this.held += dt;
      const quick = Math.min(1, this.held / TURN.after);
      const was = Math.floor(this.at);
      this.at += this.way * (TURN.slow + (TURN.fast - TURN.slow) * quick * quick) * dt;
      this.at = (this.at + DIAL) % DIAL;
      if (Math.floor(this.at) !== was) sound.play('wheel');
    }
    const near = needleAt(this.at, this.combo[this.set]!);
    // It trembles, like a hand would.
    const shake = near ? (Math.sin(now / 47) + Math.sin(now / 31)) * 0.012 : 0;
    this.needle.style.width = `${Math.max(0, Math.min(1, near + shake)) * 100}%`;
    this.needle.classList.toggle('hot', dialGap(this.at, this.combo[this.set]!) <= CLOSE_ENOUGH);
    this.dial.style.rotate = `${(-this.at / DIAL) * 360}deg`;
    this.reading.textContent = String(Math.round(this.at) % DIAL);
  }

  private press(): void {
    if (this.done) return;
    if (dialGap(this.at, this.combo[this.set]!) <= CLOSE_ENOUGH) {
      sound.play('pinSet');
      this.set++;
      this.show();
      if (this.set === COMBO) this.finish(true);
      return;
    }
    sound.play('pinMiss');
    this.slips++;
    this.show();
    this.el.classList.remove('shake');
    void this.el.offsetWidth; // restart the shake
    this.el.classList.add('shake');
    if (this.slips >= SLIPS) this.finish(false);
  }

  private show(): void {
    this.pins.replaceChildren(
      ...this.combo.map((n, i) => h('b', {}, i < this.set ? String(n).padStart(2, '0') : '??')),
    );
    this.slipsEl.textContent = `${'💥'.repeat(this.slips)}${'⚪'.repeat(SLIPS - this.slips)}`;
  }

  /** Say how it went, but never sooner than a person could have done it. */
  private finish(ok: boolean): void {
    if (this.done) return;
    this.done = true;
    const least = ok ? VAULT_CRACK_MS.min + 100 - (performance.now() - this.startedAt) : 0;
    this.hint.textContent = ok ? '🔓 Clunk. It’s open!' : '🚨 Uh oh…';
    window.setTimeout(
      () => {
        if (!this.open) return;
        this.close();
        this.report(ok);
      },
      Math.max(ok ? 500 : 300, least),
    );
  }
}
