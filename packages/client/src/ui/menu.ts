/**
 * Main menu: your character (made once, in the creator), then Play Online,
 * create a private lobby, or join friends with a code / invite link.
 */
import { SPECIES, type Avatar } from '@chip-chums/shared';
import { SPECIES_ICONS } from './creator';
import { h } from './dom';
import { onlineAvailable } from '../net/connection';

export type MenuChoice =
  | { kind: 'public' }
  | { kind: 'private' }
  | { kind: 'join'; invite: string }
  | { kind: 'offline' }
  /** Sign in to an account from another device, then join the public casino. */
  | { kind: 'transfer'; code: string };

export interface MenuProfile {
  name: string;
  avatar: Avatar;
  /** Just made in the creator: the next sign-in gives the account this look. */
  remade?: boolean;
}

const STORAGE_KEY = 'chipchums.profile';

/** The character saved on this device, or null if none has been made yet. */
export function loadProfile(storage: Pick<Storage, 'getItem'> = localStorage): MenuProfile | null {
  try {
    const saved = JSON.parse(storage.getItem(STORAGE_KEY) ?? 'null') as MenuProfile | null;
    if (saved?.name && SPECIES.includes(saved.avatar?.species)) return saved;
  } catch {
    /* fall through */
  }
  return null;
}

export function saveProfile(profile: MenuProfile): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
}

/** Reads an invite code from the page URL (?join=AB3K9Z), if present. */
export function inviteFromUrl(search = location.search): string | null {
  const code = new URLSearchParams(search).get('join');
  return code && /^[A-Za-z0-9]{6}$/.test(code) ? code.toUpperCase() : null;
}

export class MainMenu {
  readonly el: HTMLElement;
  private readonly status: HTMLElement;
  private readonly buttons: HTMLButtonElement[] = [];
  /** Buttons that need the online server (disabled in an offline-only build). */
  private readonly onlineOnly = new Set<HTMLButtonElement>();
  private profile: MenuProfile;
  private readonly card = h('div', { className: 'menu-me' });

  constructor(
    parent: HTMLElement,
    profile: MenuProfile,
    private readonly onPlay: (choice: MenuChoice, profile: MenuProfile) => void,
    private readonly onEditCharacter: () => void = () => {},
  ) {
    this.profile = profile;
    const invite = inviteFromUrl();
    const codeInput = h('input', {
      className: 'field code',
      placeholder: 'Invite code',
      maxLength: 64,
      value: invite ?? '',
    });
    const button = (label: string, cls: string, choice: () => MenuChoice | null) => {
      const b = h(
        'button',
        {
          className: `btn ${cls}`,
          onclick: () => {
            const c = choice();
            if (!c) return (this.setStatus('Type a code first', true), codeInput.focus());
            this.onPlay(c, this.profile);
          },
        },
        label,
      );
      this.buttons.push(b);
      return b;
    };

    const online = onlineAvailable();
    this.status = h('p', { className: 'status' });
    const onlineButtons = [
      button('Play Online', 'primary', () => ({ kind: 'public' })),
      button('Create Private Lobby', 'secondary', () => ({ kind: 'private' })),
    ];
    const joinButton = button('Join', 'secondary', () => {
      const invite = codeInput.value.trim();
      return invite ? { kind: 'join', invite } : null;
    });
    const transferInput = h('input', {
      className: 'field code',
      placeholder: 'CHIP-XXXXXX',
      maxLength: 16,
    });
    const transferButton = button('Use code', 'secondary', () => {
      const code = transferInput.value.trim();
      return code ? { kind: 'transfer', code } : null;
    });
    const transfer = h(
      'details',
      { className: 'transfer' },
      h('summary', {}, 'Have a transfer code?'),
      h(
        'p',
        { className: 'muted small' },
        'Moving your chips from another device? On that device, open 🏆 and get a code.',
      ),
      h('div', { className: 'join' }, transferInput, transferButton),
    );
    const offlineButton = button(
      online ? 'Play Offline' : 'Play',
      online ? 'tertiary' : 'primary',
      () => ({ kind: 'offline' }),
    );
    offlineButton.title = 'Play solo with AI patrons. Runs entirely on this device.';
    if (!online) {
      for (const b of [...onlineButtons, joinButton]) this.onlineOnly.add(b);
      codeInput.disabled = true;
    }
    this.el = h(
      'div',
      { className: 'menu' },
      h('h1', { className: 'logo' }, 'Chip Chums'),
      h(
        'p',
        { className: 'tagline' },
        'The cartoon casino for you and your friends · play money only',
      ),
      this.card,
      ...(online ? [] : [offlineButton]),
      ...onlineButtons,
      h('div', { className: 'join' }, codeInput, joinButton),
      ...(online
        ? [offlineButton, transfer]
        : [h('p', { className: 'muted small' }, 'Online play is coming soon for this version.')]),
      this.status,
    );
    parent.append(this.el);
    this.setProfile(profile);
    this.setBusy(false);
    if (invite) this.setStatus(`You were invited to a private lobby: press Join!`);
  }

  /** Show the character (after the creator, or as the server has it). */
  setProfile(profile: MenuProfile): void {
    this.profile = profile;
    const dot = (c: string) => h('span', { className: 'menu-dot', style: `background:${c}` });
    this.card.replaceChildren(
      h('span', { className: 'menu-me-icon' }, SPECIES_ICONS[profile.avatar.species]),
      h(
        'div',
        {},
        h('b', {}, profile.name),
        h('small', {}, dot(profile.avatar.fur), dot(profile.avatar.outfit), ' new looks in town'),
      ),
      h(
        'button',
        {
          className: 'menu-edit',
          title: 'Remake your critter',
          onclick: () => this.onEditCharacter(),
        },
        'Change',
      ),
    );
  }

  setStatus(text: string, error = false): void {
    this.status.textContent = text;
    this.status.classList.toggle('error', error);
  }

  setBusy(busy: boolean): void {
    for (const b of this.buttons) b.disabled = busy || this.onlineOnly.has(b);
  }

  show(visible: boolean): void {
    this.el.hidden = !visible;
  }
}
