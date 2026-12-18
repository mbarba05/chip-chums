/**
 * Keeps the installed app up to date.
 *
 * The game itself updates without this (see gameUpdater.ts). This is only for a
 * new version of the app around it, released when packages/desktop changes (see
 * release.yml), which is rare.
 *
 * The installer isn't code-signed, so Windows' Smart App Control blocks it when
 * the app runs it to relaunch, and the app never came back. So it no longer
 * installs anything itself: it tells you there's a new version and opens the
 * download page, to install it yourself the way you did the first time.
 */
import { app, dialog, shell, type BrowserWindow } from 'electron';
import updater from 'electron-updater';

const { autoUpdater } = updater;

const RELEASES = 'https://github.com/mbarba05/chip-chums/releases/latest';

/** How often a running app looks for a new version. */
export const CHECK_EVERY_MS = 60 * 60 * 1000;

export function startAutoUpdates(window: () => BrowserWindow | undefined): void {
  if (!app.isPackaged) return;
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = false;
  // One prompt per downloaded version, even if later checks find it again.
  let offered: string | null = null;

  autoUpdater.on('update-available', (info) => {
    if (offered === info.version) return;
    offered = info.version;
    const options = {
      type: 'info' as const,
      title: 'New app version',
      message: `Chip Chums ${info.version} is out.`,
      detail: 'Download the new installer from the releases page and run it when you like.',
      buttons: ['Open download page', 'Later'],
      defaultId: 0,
      cancelId: 1,
    };
    const win = window();
    void (win ? dialog.showMessageBox(win, options) : dialog.showMessageBox(options)).then(
      ({ response }) => {
        if (response === 0) void shell.openExternal(RELEASES);
      },
    );
  });
  // Offline, or GitHub is down: just try again next time.
  autoUpdater.on('error', (error) => console.warn('Update check failed:', error.message));

  const check = () => void autoUpdater.checkForUpdates().catch(() => undefined);
  check();
  setInterval(check, CHECK_EVERY_MS);
}
