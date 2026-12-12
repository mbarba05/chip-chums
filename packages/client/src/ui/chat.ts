/** Chat log + input (Enter to type, Enter to send, Esc to cancel) and the emote bar (keys 1–6). */
import { EMOTES, MAX_CHAT_LENGTH, type Emote } from '@chip-chums/shared';
import { EMOTE_ICONS } from '../characters/bubble';
import { h } from './dom';

const VISIBLE_MS = 12_000;
const MAX_LINES = 40;

export class ChatBox {
  readonly el: HTMLElement;
  private readonly log = h('div', { className: 'chat-log' });
  private readonly input: HTMLInputElement;

  constructor(
    parent: HTMLElement,
    private readonly onSend: (text: string) => void,
    onEmote: (emote: Emote) => void,
  ) {
    this.input = h('input', {
      className: 'chat-input',
      placeholder: 'Say something… (Enter to send)',
      maxLength: MAX_CHAT_LENGTH,
      hidden: true,
    });
    this.input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        const text = this.input.value.trim();
        if (text) this.onSend(text);
        this.close();
      } else if (e.key === 'Escape') {
        this.close();
      }
    });
    this.input.addEventListener('blur', () => this.close());

    const emotes = h('div', { className: 'emotes' });
    EMOTES.forEach((emote, i) => {
      emotes.append(
        h(
          'button',
          { className: 'emote', title: `${emote} (${i + 1})`, onclick: () => onEmote(emote) },
          EMOTE_ICONS[emote],
        ),
      );
    });

    this.el = h('div', { className: 'chat', hidden: true }, this.log, this.input, emotes);
    parent.append(this.el);

    window.addEventListener('keydown', (e) => {
      if (this.el.hidden || e.target instanceof HTMLInputElement || e.repeat) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        this.open();
      } else if (/^Digit[1-6]$/.test(e.code)) {
        onEmote(EMOTES[Number(e.code.slice(5)) - 1]!);
      }
    });
  }

  get typing(): boolean {
    return !this.input.hidden;
  }

  show(visible: boolean): void {
    this.el.hidden = !visible;
    if (!visible) {
      this.close();
      this.log.replaceChildren();
    }
  }

  add(name: string, text: string, system = false): void {
    const line = h(
      'div',
      { className: system ? 'line system' : 'line' },
      system ? null : h('b', {}, `${name}: `),
      text,
    );
    this.log.append(line);
    while (this.log.childElementCount > MAX_LINES) this.log.firstElementChild?.remove();
    setTimeout(() => line.classList.add('old'), VISIBLE_MS);
    this.log.scrollTop = this.log.scrollHeight;
  }

  private open(): void {
    this.input.hidden = false;
    this.el.classList.add('open');
    this.input.focus();
  }

  private close(): void {
    this.input.value = '';
    this.input.hidden = true;
    this.el.classList.remove('open');
    this.input.blur();
  }
}
