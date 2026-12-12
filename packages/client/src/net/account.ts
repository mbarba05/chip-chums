/**
 * The saved account token. It's what brings a returning player back to their
 * chips, cash and stats: there are no passwords, so the token IS the account
 * (like a guest login on a console). It stays on this device only.
 */
const TOKEN_KEY = 'chipchums.token';
/** Offline play has its own accounts, so its own token. */
const OFFLINE_TOKEN_KEY = 'chipchums.offlineToken';
const keyFor = (offline: boolean) => (offline ? OFFLINE_TOKEN_KEY : TOKEN_KEY);

export function loadToken(offline = false): string | undefined {
  try {
    return localStorage.getItem(keyFor(offline)) ?? undefined;
  } catch {
    return undefined; // storage blocked (private browsing): play as a new guest
  }
}

export function saveToken(token: string, offline = false): void {
  try {
    localStorage.setItem(keyFor(offline), token);
  } catch {
    // Can't save: progress lasts for this visit only.
  }
}
