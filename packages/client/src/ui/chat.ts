/**
 * Chat: the log, always showing (scroll it for older lines), which you can put away with
 * its – button and bring back with 💬; the input (Enter to type, Enter to send, Esc to
 * cancel); and the emote bar (keys 1–6).
 */
import { EMOTES, MAX_CHAT_LENGTH, type Emote } from '@chip-chums/shared';
import { EMOTE_ICONS } from '../characters/bubble';
import { h } from './dom';

const MAX_LINES = 100;
/** Whether the log is put away, kept for next time. */
const MINIMIZED_KEY = 'chipchums.chatMinimized';

export class ChatBox {
  readonly el: HTMLElement;
  private readonly log = h('div', { className: 'chat-log' });
  private readonly panel: HTMLElement;
  private readonly restore: HTMLButtonElement;
  private readonly input: HTMLInputElement;
  /** Lines since the log was put away. */
  private unread = 0;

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

    this.panel = h(
      'div',
      { className: 'chat-panel' },
      h(
        'div',
        { className: 'chat-head' },
        h('span', {}, '💬 Chat'),
        h(
          'button',
          {
            className: 'chat-toggle',
            title: 'Put the chat away',
            onclick: () => this.setMinimized(true),
          },
          '–',
        ),
      ),
      this.log,
    );
    this.restore = h(
      'button',
      {
        className: 'chat-restore',
        title: 'Show the chat',
        onclick: () => this.setMinimized(false),
      },
      '💬',
    );
    this.el = h(
      'div',
      { className: 'chat', hidden: true },
      this.panel,
      this.restore,
      this.input,
      emotes,
    );
    this.setMinimized(localStorage.getItem(MINIMIZED_KEY) === '1');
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
    // Keep following the newest lines, unless you've scrolled up to read older ones.
    const atBottom = this.log.scrollHeight - this.log.scrollTop - this.log.clientHeight < 24;
    this.log.append(line);
    while (this.log.childElementCount > MAX_LINES) this.log.firstElementChild?.remove();
    if (atBottom) this.log.scrollTop = this.log.scrollHeight;
    if (this.minimized) {
      this.unread++;
      this.restore.textContent = `💬 ${this.unread}`;
    }
  }

  /** Smaller (narrower, fewer lines), clear of a game's controls at the bottom of the screen. */
  setCompact(compact: boolean): void {
    this.el.classList.toggle('compact', compact);
    if (!this.minimized) this.log.scrollTop = this.log.scrollHeight;
  }

  get minimized(): boolean {
    return this.panel.hidden === true;
  }

  /** Put the log away (just the 💬 button showing), or bring it back as it was. */
  setMinimized(minimized: boolean): void {
    this.panel.hidden = minimized;
    this.restore.hidden = !minimized;
    this.unread = 0;
    this.restore.textContent = '💬';
    localStorage.setItem(MINIMIZED_KEY, minimized ? '1' : '0');
    if (!minimized) this.log.scrollTop = this.log.scrollHeight;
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
