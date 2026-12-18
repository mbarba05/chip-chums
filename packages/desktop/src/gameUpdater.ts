/**
 * Keeps the game itself up to date without a new installer.
 *
 * The installer isn't code-signed, so Windows (Smart App Control) blocks every new one,
 * and an update that relaunched through it never came back. But the app is just a window
 * around the web client, so the game's files can be updated on their own: the same build
 * GitHub Pages serves, downloaded into the app's data folder and checked file by file
 * against the SHA-256 in its `files.json`. No new program, nothing for Windows to block.
 *
 * Checks when the app starts and every hour. A new build is offered with "Reload now" or
 * "Later" (it's used the next time the app opens).
 */
import { app, dialog, net, type BrowserWindow } from 'electron';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { buildFolder, parseFileList, type FileList } from './gameFiles.js';

/** Where the web client is published. */
const SITE = 'https://mbarba05.github.io/chip-chums/';
const CHECK_EVERY_MS = 60 * 60 * 1000;

const dataDir = () => join(app.getPath('userData'), 'game');
const pointer = () => join(dataDir(), 'current.txt');

function readList(folder: string): FileList | null {
  try {
    return parseFileList(JSON.parse(readFileSync(join(folder, 'files.json'), 'utf8')));
  } catch {
    return null;
  }
}

/** The newest downloaded game (if there's a complete one), else the one the app came with. */
export function gameFolder(bundled: string): string {
  try {
    const build = readFileSync(pointer(), 'utf8').trim();
    const folder = join(dataDir(), buildFolder(build));
    if (readList(folder)?.build === build && existsSync(join(folder, 'index.html'))) return folder;
  } catch {
    // Nothing downloaded yet.
  }
  return bundled;
}

async function fetchBytes(url: string): Promise<Buffer> {
  const res = await net.fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error(`${res.status} for ${url}`);
  return Buffer.from(await res.arrayBuffer());
}

/** Download a build into its folder, every file checked. Returns its folder. */
async function download(list: FileList): Promise<string> {
  const folder = join(dataDir(), buildFolder(list.build));
  const temp = `${folder}.part`;
  rmSync(temp, { recursive: true, force: true });
  for (const [path, hash] of Object.entries(list.files)) {
    const bytes = await fetchBytes(SITE + path.split('/').map(encodeURIComponent).join('/'));
    if (createHash('sha256').update(bytes).digest('hex') !== hash)
      throw new Error(`${path} didn't match its hash`);
    const file = join(temp, ...path.split('/'));
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, bytes);
  }
  writeFileSync(join(temp, 'files.json'), JSON.stringify(list));
  rmSync(folder, { recursive: true, force: true });
  renameSync(temp, folder);
  return folder;
}

export function startGameUpdates(
  current: () => string,
  use: (folder: string) => void,
  window: () => BrowserWindow | undefined,
): void {
  if (!app.isPackaged) return;
  let busy = false;
  let offered: string | null = null;

  const check = async () => {
    if (busy) return;
    busy = true;
    try {
      const list = parseFileList(JSON.parse((await fetchBytes(`${SITE}files.json`)).toString()));
      if (!list || list.build === readList(current())?.build || list.build === offered) return;
      const folder = await download(list);
      mkdirSync(dataDir(), { recursive: true });
      writeFileSync(pointer(), list.build);
      offered = list.build;
      const win = window();
      const options = {
        type: 'info' as const,
        title: 'Game updated',
        message: 'A new version of Chip Chums is ready.',
        detail: 'Reload now to play it, or later: it’s used the next time you open the app.',
        buttons: ['Reload now', 'Later'],
        defaultId: 0,
        cancelId: 1,
      };
      const { response } = await (win
        ? dialog.showMessageBox(win, options)
        : dialog.showMessageBox(options));
      if (response === 0) {
        use(folder);
        window()?.reload();
      }
    } catch (error) {
      // Offline, or GitHub is down: try again next time.
      console.warn('Game update failed:', (error as Error).message);
    } finally {
      busy = false;
    }
  };
  void check();
  setInterval(() => void check(), CHECK_EVERY_MS);
}
