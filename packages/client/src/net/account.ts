/**
 * The saved account token. It's what brings a returning player back to their
 * chips, cash and stats: there are no passwords, so the token IS the account
 * (like a guest login on a console). It stays on this device only.
 */
const TOKEN_KEY = 'chipchums.token';

export function loadToken(): string | undefined {
  try {
    return localStorage.getItem(TOKEN_KEY) ?? undefined;
  } catch {
    return undefined; // storage blocked (private browsing): play as a new guest
  }
}

export function saveToken(token: string): void {
  try {
    localStorage.setItem(TOKEN_KEY, token);
  } catch {
    // Can't save: progress lasts for this visit only.
  }
}
