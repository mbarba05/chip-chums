/**
 * Your health and stamina bars, under the lobby card, with your fitness levels beside them
 * (see the shared body.ts). The stamina runs on this screen; health comes from the server.
 */
import {
  LOW_HEALTH,
  MAX_HEALTH,
  shownLevel,
  staminaMax,
  stepStamina,
  type BodyView,
} from '@chip-chums/shared';
import { h } from './dom';

export class BodyHud {
  private readonly healthFill = h('div', { className: 'body-fill health' });
  private readonly staminaFill = h('div', { className: 'body-fill stamina' });
  private readonly levels = h('div', { className: 'body-levels' });
  private readonly el: HTMLElement;
  body: BodyView = {
    health: MAX_HEALTH,
    endurance: 0,
    strength: 0,
    enduranceNext: 0,
    strengthNext: 0,
  };
  private stamina = { value: staminaMax(0), rest: 0, winded: false };

  constructor(parent: HTMLElement) {
    this.el = h(
      'div',
      { className: 'body-hud', hidden: true },
      h(
        'div',
        { className: 'body-bar', title: 'Health' },
        h('span', {}, '❤️'),
        h('div', { className: 'body-track' }, this.healthFill),
      ),
      h(
        'div',
        { className: 'body-bar', title: 'Stamina: for running' },
        h('span', {}, '⚡'),
        h('div', { className: 'body-track' }, this.staminaFill),
      ),
      this.levels,
    );
    parent.append(this.el);
    this.set(this.body);
  }

  show(visible: boolean): void {
    this.el.hidden = !visible;
  }

  set(body: BodyView): void {
    this.body = body;
    this.healthFill.style.width = `${(body.health / MAX_HEALTH) * 100}%`;
    this.healthFill.classList.toggle('low', body.health < LOW_HEALTH);
    const e = shownLevel(body.endurance);
    const s = shownLevel(body.strength);
    this.levels.textContent = `🏃 ${e}  💪 ${s}`;
    this.levels.title = `Endurance level ${e} · Strength level ${s} (train at Paw Power Gym)`;
  }

  /** One frame: drain while running, refill after. Returns whether you can run now. */
  frame(sprinting: boolean, dt: number): boolean {
    this.stamina = stepStamina(this.stamina, sprinting, this.body.endurance, dt);
    const max = staminaMax(this.body.endurance);
    this.staminaFill.style.width = `${(this.stamina.value / max) * 100}%`;
    this.staminaFill.classList.toggle('low', this.stamina.winded);
    return !this.stamina.winded && this.body.health >= LOW_HEALTH;
  }
}
