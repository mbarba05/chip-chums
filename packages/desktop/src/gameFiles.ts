/**
 * Pure helpers for updating the game in place (no Electron imports, so they're testable).
 *
 * Every build of the web client lists its files and their SHA-256 in `files.json`. The app
 * fetches that list from GitHub Pages and, when it's a new build, downloads the files into
 * its own folder, checks each against its hash, and plays from there.
 */

export interface FileList {
  build: string;
  files: Record<string, string>;
}

/** Is this a file list we can trust the shape of (and every path in it safe)? */
export function parseFileList(json: unknown): FileList | null {
  if (!json || typeof json !== 'object') return null;
  const { build, files } = json as Partial<FileList>;
  if (typeof build !== 'string' || !/^[\w.-]{1,80}$/.test(build)) return null;
  if (!files || typeof files !== 'object') return null;
  const entries = Object.entries(files);
  if (!entries.length || !('index.html' in files)) return null;
  for (const [path, hash] of entries) {
    if (typeof hash !== 'string' || !/^[0-9a-f]{64}$/.test(hash)) return null;
    const parts = path.split('/');
    if (parts.some((p) => !p || p === '.' || p === '..' || p.includes(':') || p.includes('\\')))
      return null;
  }
  return { build, files };
}

/** The folder a build is kept in (inside the app's own data folder). */
export const buildFolder = (build: string) => `game-${build}`;
