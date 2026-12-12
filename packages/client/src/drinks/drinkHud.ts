/** The pill above the emote bar while you hold a drink, plus the nap screen. */
import { DRINKS, drunkStage, type DrinkStatus } from '@chip-chums/shared';
import { h } from '../ui/dom';

const STAGE_LABELS = { sober: '', tipsy: 'Tipsy 🥴', drunk: 'Drunk 🥴', wasted: 'Wasted 😵‍💫' };

export class DrinkHud {
  private readonly pill = h('div', { className: 'drink-hud', hidden: true });
  private readonly nap = h('div', { className: 'nap-screen', hidden: true });
  /** What's drawn, so a frame with no change skips the DOM work. */
  private drawn = '';

  constructor(parent: HTMLElement) {
    parent.append(this.pill, this.nap);
  }

  /** Redraw from your status and current drunk level. */
  render(status: DrinkStatus | undefined, level: number, asleepFor: number, seated: boolean): void {
    const stage = STAGE_LABELS[drunkStage(level)];
    const held = status?.held;
    const seconds = Math.ceil(asleepFor / 1000);
    const key = `${held?.drink}:${held?.fill}:${stage}:${seconds > 0 ? seconds : 0}:${seated}`;
    if (key === this.drawn) return;
    this.drawn = key;
    this.nap.hidden = seconds <= 0;
    if (seconds > 0) this.nap.textContent = `💤 You nodded off… waking up in ${seconds}`;
    // Table screens own the bottom of the screen while seated (F still sips).
    this.pill.hidden = seated || (!held && !stage);
    if (this.pill.hidden) return;
    this.pill.innerHTML = '';
    if (held) {
      const d = DRINKS[held.drink];
      const meter = h('div', { className: 'meter' }, h('div'));
      meter.style.setProperty('--fill', d.color);
      (meter.firstChild as HTMLElement).style.width = `${Math.round(held.fill * 100)}%`;
      this.pill.append(
        h('span', {}, `${d.emoji} ${d.name}`),
        meter,
        h('span', {}, h('kbd', {}, 'F'), ' sip'),
        h('span', {}, h('kbd', {}, 'X'), ' put down'),
      );
    }
    if (stage) this.pill.append(h('span', { className: 'stage' }, stage));
  }

  hide(): void {
    this.drawn = '';
    this.pill.hidden = true;
    this.nap.hidden = true;
  }
}
