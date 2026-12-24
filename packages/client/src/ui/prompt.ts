import type { InteractionPoint } from '../world/interactions';

/** The "[E] sit at Blackjack" bubble shown when the player is near something. */
export class InteractPrompt {
  private readonly el = document.createElement('div');
  private shownId: string | undefined;

  constructor(parent: HTMLElement) {
    this.el.className = 'prompt';
    this.el.hidden = true;
    parent.append(this.el);
  }

  show(point: InteractionPoint | undefined): void {
    // (The same spot can say something new, as when a house is bought.)
    const id = point && `${point.id}|${point.label}|${point.detail ?? ''}`;
    if (id === this.shownId) return;
    this.shownId = id;
    this.el.hidden = !point;
    if (!point) return;
    this.el.replaceChildren();
    const key = document.createElement('kbd');
    key.textContent = point.key ?? 'E';
    const label = document.createElement('span');
    label.textContent = point.label;
    this.el.append(key, label);
    if (point.detail) {
      const detail = document.createElement('small');
      detail.textContent = point.detail;
      this.el.append(detail);
    }
  }
}

/** Short message that fades away (errors, "seated", etc.). */
export function toast(parent: HTMLElement, text: string, ms = 2600): void {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = text;
  parent.append(el);
  setTimeout(() => el.classList.add('out'), ms);
  setTimeout(() => el.remove(), ms + 400);
}
