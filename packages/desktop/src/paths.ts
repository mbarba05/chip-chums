/** Pure helpers for the desktop app (no Electron imports, so they're unit-testable). */
import { join, resolve } from 'node:path';

/**
 * Where the built web client lives: packed next to the app in a release,
 * or the client package's build output when running from the repo.
 */
export function clientDir(packaged: boolean, resourcesPath: string, here: string): string {
  return packaged ? join(resourcesPath, 'client') : resolve(here, '../../client/dist');
}

/**
 * Turn a URL path into a safe relative file path, or null if it tries to
 * escape the client folder. "/" serves index.html.
 */
export function safeAssetPath(pathname: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  const parts = decoded.split(/[/\\]+/).filter(Boolean);
  if (parts.some((p) => p === '..' || p.includes(':') || p.includes('\0'))) return null;
  return parts.length ? parts.join('/') : 'index.html';
}

/**
 * Everything comes from the app itself; the only network traffic is the
 * WebSocket to the online game server.
 */
export const contentSecurityPolicy = [
  "default-src 'self'",
  "script-src 'self'",
  "worker-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "connect-src 'self' wss: ws:",
  "object-src 'none'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
].join('; ');
